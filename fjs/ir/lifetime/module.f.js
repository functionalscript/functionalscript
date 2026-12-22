/**
 * The lifetime pass: a module's plain stage to its owned stage
 * ([definition.md: Stages](../../../doc/sasha-gil/ir/definition.md#stages)).
 * In the plain stage a module reads a value of a sealed type as often as it
 * needs, and nothing copies or drops one. In the owned stage each owned
 * value is consumed once on every path. The pass writes the `dup` and the
 * `drop` that each sealed type's interface names between the two, as
 * definition.md's prototype pass did, and the
 * [check of the owned stage](../check/owned/module.f.js) then checks what
 * it wrote, so a mistake of the pass is a refusal, never a leak.
 *
 * - **Temporaries get names first.** A value of a sealed type that is only
 *   lent, as a borrowed argument or the operand of a `match`, is bound to a
 *   local, so that something drops it after the call or the arms. So is an
 *   argument, a loop's first value or a repeat's next value that may leave,
 *   by a `br` out of the call or the loop, so that nothing is taken over
 *   before it leaves: what the parts before it give is still in locals
 *   then, which the `br` drops. Every part before either that does
 *   something is bound too, which keeps the order of evaluation.
 * - **A local moves at its last use** where its context takes the value
 *   over: an `own` argument, a `let`, a loop's first or next value, a
 *   function's result or a region's value. Any other such use, and such a
 *   use of a borrow, is a `dup` of it, and a use that borrows lends it. A
 *   `match` lends what its operand reads to each arm that names the
 *   operand, and only to those, so the arms of an `if` may move what its
 *   condition read.
 * - **A `let` owns its value, a loop its parameters, a function its result
 *   and a constant its value**, where they are of a sealed type.
 * - **A constant is a borrow**, and so is a string literal, which nothing
 *   drops: a use that takes it over is a `dup` of it.
 * - **A function that `lends` answers a borrow** of what its borrowed
 *   arguments lean on ([type-system.md](../../../doc/sasha-gil/ir/type-system.md#parameter-modes-and-what-a-call-returns)),
 *   as an item read through its container is. A `let` of a lent value, a
 *   constant, a borrow or a `match` whose arms answer such values, binds
 *   it as it is, leaning on the locals that it reads, which live while it
 *   does: nothing drops it, and a use that takes it over copies it.
 * - **A product takes its fields as its context takes it**, as the
 *   [owned-stage check](../check/owned/module.f.js) says: one that a `let`,
 *   a region or a `br` takes over takes over each field of a sealed type,
 *   which moves a local at its last use and copies it anywhere else, and
 *   one that is only read borrows them. A `let` of a product that holds a
 *   sealed value binds a product local, whose fields are locals of their
 *   own, named `p[k]`: a field moves at its last use and is copied where it
 *   is taken over before, and what is left of the fields is dropped where
 *   the `let` ends. A read of the product reads each field, so a field is
 *   live while the product is: it moves at the last use of the product, and
 *   a field taken over before it is a copy. A `get` of the product that is
 *   taken over is a product of its fields, each so taken. So a region, a
 *   loop among them, may answer a product of what it owns.
 * - **What a scope still owns is dropped where it ends**, after its value
 *   is computed: a `let`'s local, an `own` parameter, a loop's parameter.
 *   What one arm of a `match` consumed, each other arm drops. A term of
 *   type `never` does not complete, so nothing is dropped after it: a `br`
 *   drops what it leaves first, and so does a call that answers `never`,
 *   as a throw does, of what the function owns and the call does not
 *   borrow, while a `trap` abandons it.
 * - **Inside a `block` or a `loop`, the locals of the regions around it are
 *   lent**, and a `br` drops what the regions that it leaves own, after its
 *   value, which a local holds meanwhile.
 * - **A linear type has no `dup` and no `drop`**, so a use that would need
 *   one is refused. Its defining module ends an owner with `release`,
 *   which takes it over, as an `own` argument does.
 * - **A type that the module defines is counted on its bits.** Its `dup`
 *   and its `drop` are the module's own, over its carrier's bits, so a
 *   copy of `e` is `seal(t, self.dup(unseal(e)))`, `t` the type of `e`,
 *   and a drop of `x` is `self.drop(release(x))`
 *   ([defined-hooks.md](../../../doc/sasha-gil/ir/defined-hooks.md)).
 * - **A store of a `release` takes its operand over.** A slot function
 *   that stores writes `Memory.store64(a, release(v))`, so `v` moves at its
 *   last use there, as into an `own` parameter, and is copied before it
 *   where it is borrowed or used again.
 * - **A copy type needs neither.** A sealed type whose every variant its
 *   interface names as copy, as Any names `undefined`, `null` and
 *   `boolean`, is used as a float is: the pass writes no `dup` and no
 *   `drop` of it, and nothing owns it.
 *
 * New locals are named `$0`, `$1`, … in each function, past any name that
 * the function binds already.
 *
 * @module
 *
 * @import { Result } from '../../types/result/types.ts'
 * @import { OrderedMap } from '../../types/ordered_map/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { Names, Row } from '../names/types.ts'
 * @import { RefMap } from '../../types/ref_map/types.ts'
 * @import { ConstantOf, FunctionOf, Interface, LoopParamOf, Module, Sealed, SealedDef, Signature, Term, Type, Typed, TypedArm, TypedTerm } from '../types.ts'
 * @import { _Env, _Exits, _Frame, _Go, _Later, _Local, _Mode, _Asked, _Lefts, _Name, _Reach, _Reached, _Reaches, _Step, _Steps, _Target } from './private.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { error, ok, okList } from '../../types/result/module.f.js'
import { at, empty, entries, fromEntries, remove, setReplace } from '../../types/ordered_map/module.f.js'
import { checkPlain } from '../check/module.f.js'
import { definedBy, equal, fieldName, freshName, interfacesOf, isCopy, isLocalName, isOwn, never } from '../module.f.js'
import { quote, show } from '../print/module.f.js'
import { concat } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { add, among, changedSince, either, has, holding, inOrder, list, none, noRow, of, of as of_, put, rowOf, take, without } from '../names/module.f.js'
import { empty as noRefs } from '../../types/ref_map/module.f.js'

/** No name. @type {readonly string[]} */
const nothing = []

// terms

/** What a sealed type's interface, of `imports`, says of it. @type {(imports: OrderedMap<Interface>, t: Sealed) => SealedDef} */
const defIn = (imports, [, module, name]) => assertNotNullish(assertNotNullish(at(module)(imports)).types.find(([k]) => k === name))[1]

/** What a sealed type's interface says of it. @type {(env: _Env, t: Sealed) => SealedDef} */
const defOf = (env, t) => defIn(env.imports, t)

/**
 * Whether a type is counted: sealed, and not copy, so that the pass writes
 * its `dup` and its `drop`.
 *
 * @param {_Env} env
 * @param {Type} t
 * @returns {t is Sealed}
 */
const counted = (env, t) => t[0] === 'sealed' && !isCopy(defOf(env, t), t)

/** Whether a value of a type holds a counted value: it is one, or a product with a field that holds one. @type {(env: _Env, t: Type) => boolean} */
const holds = (env, t) => counted(env, t) || (t[0] === 'product' && t[1].some(([, x]) => holds(env, x)))

/**
 * Whether a term is a value already, so that naming it changes no order of evaluation: a local, a literal, a
 * constant that the module does not guard, a function's code or a field of such a value. A guarded constant's
 * read may trap before `init` evaluates it, so it keeps its place among the terms around it.
 *
 * @type {(env: _Env, x: Typed) => boolean}
 */
const isSimple = (env, [, t]) => t[0] === 'get' || t[0] === 'lit' || t[0] === 'code' || (t[0] === 'field' && isSimple(env, t[1]))
    || (t[0] === 'constant' && !(t[1] === 'self' && env.guarded.includes(t[2])))

/**
 * Whether a term may complete. A term of type `never` does not, and the
 * checker refuses one where a value is used, so it is the body of a
 * function, a `block`, a `loop`, a `let` or an arm, and nothing else.
 *
 * @type {(t: Typed) => boolean}
 */
const completes = ([type]) => !equal(type, never)

/**
 * The name that a chain of fields of a local reads, `p[k]` for a field `k`
 * of `p`, at any depth, which is the local that the field is where `p` is a
 * product local; `null` for any other term.
 *
 * @type {(t: TypedTerm) => string | null}
 */
const pathOf = t => {
    if (t[0] === 'get') { return t[1] }
    if (t[0] !== 'field') { return null }
    const p = pathOf(t[1][1])
    return p === null ? null : fieldName(p, t[2])
}

/** The names of the fields of what `x` names, of a type, at any depth. @type {(x: string, t: Type) => readonly string[]} */
const pathsOf = (x, t) => t[0] !== 'product' ? nothing : t[1].flatMap(([k, f]) => {
    const p = fieldName(x, k)
    return [p, ...pathsOf(p, f)]
})

/** A set of names without a local of a type, and without its fields. @type {(names: Names, x: string, t: Type) => Names} */
const unbound = (names, x, t) => pathsOf(x, t).reduce(without, without(names, x))

/**
 * The locals that a term reads, a field of a local by its name `p[k]`,
 * from those that its parts read, which `rec` gives with the terms it has
 * read so far.
 *
 * @type {(rec: (memo: RefMap, x: Typed) => readonly [Names, RefMap], memo: RefMap, x: Typed) => readonly [Names, RefMap]}
 */
const freeOf = (rec, memo, [, t]) => {
    /** @type {(acc: readonly [Names, RefMap], y: Typed) => readonly [Names, RefMap]} */
    const more = ([names, m], y) => {
        const [f, m1] = rec(m, y)
        return [either(names, f), m1]
    }
    /** @type {(ts: readonly Typed[]) => readonly [Names, RefMap]} */
    const all = ts => ts.reduce(more, [none, memo])
    switch (t[0]) {
        case 'get': { return [of([t[1]]), memo] }
        case 'let': {
            const [e, m1] = rec(memo, t[2])
            const [body, m2] = rec(m1, t[3])
            return [either(e, unbound(body, t[1], t[2][0])), m2]
        }
        case 'op': { return all(t[2]) }
        case 'call': { return all(t[3]) }
        case 'call_ref': { return all([t[1], ...t[2]]) }
        case 'make': { return all(t[1].map(([, x]) => x)) }
        case 'field': {
            const p = pathOf(t)
            return p === null ? rec(memo, t[1]) : [of([p]), memo]
        }
        case 'variant': { return rec(memo, t[3]) }
        case 'match': {
            const [operand] = t[1]
            return t[2].reduce(
                /** @type {(acc: readonly [Names, RefMap], arm: TypedArm) => readonly [Names, RefMap]} */
                ([names, m], [, binder, body]) => {
                    const [f, m1] = rec(m, body)
                    return [either(names, binder === null ? f : unbound(f, binder, operand)), m1]
                },
                rec(memo, t[1]))
        }
        case 'block': { return rec(memo, t[3]) }
        case 'loop': {
            const [firsts, m1] = all(t[2].map(([, , first]) => first))
            const [body, m2] = rec(m1, t[3])
            return [either(firsts, t[2].reduce((r, [k, type]) => unbound(r, k, type), body)), m2]
        }
        case 'br': { return rec(memo, t[2]) }
        default: { return [none, memo] }
    }
}

/** Whether a term has no term in it. @type {(t: TypedTerm) => boolean} */
const isLeaf = t => {
    switch (t[0]) {
        case 'let': case 'op': case 'call': case 'call_ref': case 'make': case 'field': case 'variant':
        case 'match': case 'block': case 'loop': case 'br': { return false }
        default: { return true }
    }
}

/**
 * The locals that a term reads, and every term in it noted with those that
 * it reads, so that each is found once however often the pass asks.
 *
 * @type {(memo: RefMap, x: Typed) => readonly [Names, RefMap]}
 */
const freeIn = (memo, x) => {
    const [names, m] = freeOf(freeIn, memo, x)
    // a term of no part is read as fast as it is found
    return [names, isLeaf(x[1]) ? m : m(x, names)[1]]
}

/** The locals that a term of the function reads. @type {(env: _Env, x: Typed) => Names} */
const free = (env, x) => {
    const [found] = env.free(x)
    return found === undefined ? freeIn(env.free, x)[0] : /** @type {Names} */ (found)
}

/** Some names, with those that a term binds: of a `let`, of an arm and of a loop's parameter. @type {(names: Names, x: Typed) => Names} */
const boundIn = (names, [, t]) => {
    switch (t[0]) {
        case 'let': { return boundIn(boundIn(add(names, t[1]), t[2]), t[3]) }
        case 'op': { return t[2].reduce(boundIn, names) }
        case 'call': { return t[3].reduce(boundIn, names) }
        case 'call_ref': { return t[2].reduce(boundIn, boundIn(names, t[1])) }
        case 'make': { return t[1].reduce((r, [, x]) => boundIn(r, x), names) }
        case 'field': { return boundIn(names, t[1]) }
        case 'variant': { return boundIn(names, t[3]) }
        case 'match': { return t[2].reduce((r, [, binder, body]) => boundIn(binder === null ? r : add(r, binder), body), boundIn(names, t[1])) }
        case 'block': { return boundIn(names, t[3]) }
        case 'loop': { return boundIn(t[2].reduce((r, [k, , first]) => boundIn(add(r, k), first), names), t[3]) }
        case 'br': { return boundIn(names, t[2]) }
        default: { return names }
    }
}

/** Why a function with a local of a name that a field's may be is refused. @type {(fn: string, x: string) => string} */
const notLocal = (fn, x) => `${fn}: a local is named ${x}, and a name with [ is a field's`

// new names

/** The first name `$k`, from `k = n`, that the function does not take, and the number after it. @type {(taken: Names, n: number) => readonly [string, number]} */
const fresh = (taken, n) => freshName(x => !has(taken, x), k => `$${k}`, n)

/** `count` new names, and the number after the last. @type {(taken: Names, count: number, n: number) => readonly [readonly string[], number]} */
const freshMany = (taken, count, n) => {
    /** @type {List<string>} */
    let names = null
    let m = n
    let left = count
    while (left > 0) {
        const [x, m1] = fresh(taken, m)
        names = concat(names)([x])
        m = m1
        left = left - 1
    }
    return [toArray(names), m]
}

// the environment

/** A refusal, with the function's name. @type {(env: _Env, message: string) => Result<never, string>} */
const no = (env, message) => error(`${env.fn}: ${message}`)

/** The signature of a function that a call names. @type {(env: _Env, module: string, name: string) => Signature} */
const signatureOf = (env, module, name) => module === 'self' ? assertNotNullish(at(name)(env.functions))
    : assertNotNullish(assertNotNullish(at(module)(env.imports)).functions.find(([k]) => k === name))[1]

/** A local, as the pass sees it. @type {(env: _Env, x: string) => _Local} */
const localOf = (env, x) => assertNotNullish(at(x)(env.locals))

/** A scope with one more local. @type {(env: _Env, x: string, l: _Local) => _Env} */
const bind = (env, x, l) => ({
    ...env,
    locals: setReplace(x)(l)(env.locals),
    // a product that borrows is found from each local that it reads
    leaners: l[0] !== 'view' ? env.leaners : list(l[3]).reduce((m, z) => setReplace(z)(add(at(z)(m) ?? none, x))(m), env.leaners),
})

/**
 * A scope inside one region more, which a label opens: `outer` are the
 * owned locals of the region around it where it begins.
 *
 * @type {(env: _Env, label: string, outer: Row, target: _Target) => _Env}
 */
const entered = (env, label, outer, target) => {
    const around = env.frames
    const depth = around === null ? 0 : around.depth + 1
    /** @type {_Frame} */
    const frame = { label, outer, target, depth, owning: around === null ? null : around.outer.size !== 0 ? around : around.owning }
    return { ...env, frames: frame, labels: setReplace(label)(frame)(env.labels) }
}

/**
 * The owned locals that the regions deeper than `depth` keep for the ones
 * around them, outermost first: what a `br` to the region at that depth,
 * or with `-1` a throw, leaves behind besides what its own region owns.
 * Only the regions that keep some are walked.
 *
 * @type {(env: _Env, depth: number) => readonly string[]}
 */
const ownedWithin = (env, depth) => {
    /** @type {List<Row>} */
    let rows = null
    let frame = env.frames === null || env.frames.outer.size !== 0 ? env.frames : env.frames.owning
    while (frame !== null && frame.depth > depth) {
        rows = concat([frame.outer])(rows)
        frame = frame.owning
    }
    return toArray(rows).flatMap(inOrder)
}

/**
 * The local that a name reads: the local of that name, or for a field `p[k]`
 * of a local that is no product local, the local `p`.
 *
 * @type {(env: _Env, x: string) => _Local}
 */
const localAt = (env, x) => {
    const l = at(x)(env.locals)
    return l !== undefined && l !== null ? l : localAt(env, x.slice(0, x.lastIndexOf('[')))
}

/** The locals that a local leans on: what a product was made from, and nothing for any other local. @type {(env: _Env, x: string) => Names} */
const leansOn = (env, x) => {
    const l = localAt(env, x)
    return l[0] === 'view' ? l[1] : none
}

/** Some locals, with those that the products among them lean on. @type {(env: _Env, names: Names) => Names} */
const leaning = (env, names) => list(names).reduce((r, x) => either(r, leansOn(env, x)), names)

/** No field of a local. @type {_Reaches} */
const noReach = { by: empty, count: 0 }

/** Some fields of locals and one more. @type {(r: _Reaches, reach: _Reach) => _Reaches} */
const reaching = (r, reach) => {
    const key = reach[1].reduce(fieldName, reach[0])
    const there = at(key)(r.by)
    return there !== null && there !== undefined ? r : { by: setReplace(key)(reach)(r.by), count: r.count + 1 }
}

/** The fields of locals of either: the fewer are added to the more. @type {(a: _Reaches, b: _Reaches) => _Reaches} */
const reaches = (a, b) => a.count >= b.count ? toArray(entries(b.by)).reduce((r, [, reach]) => reaching(r, reach), a)
    : toArray(entries(a.by)).reduce((r, [, reach]) => reaching(r, reach), b)

/** All that a term reads, each as a local. @type {(env: _Env, x: Typed) => _Reaches} */
const readWhole = (env, x) => list(free(env, x)).reduce((r, y) => reaching(r, [y, []]), noReach)

/** The terms inside a term whose value is not the term's own. @type {(t: TypedTerm) => readonly Typed[]} */
const partsIn = t => {
    switch (t[0]) {
        case 'op': { return t[2] }
        case 'call': { return t[3] }
        case 'call_ref': { return [t[1], ...t[2]] }
        case 'make': { return t[1].map(([, x]) => x) }
        case 'variant': { return [t[3]] }
        default: { return [] }
    }
}

/** Nothing leaves. @type {_Lefts} */
const noLeft = { by: empty, count: 0 }

/** What leaves, and more for one label. @type {(r: _Lefts, label: string, from: _Reaches) => _Lefts} */
const leaving = (r, label, from) => {
    const there = at(label)(r.by)
    return there === null || there === undefined ? { by: setReplace(label)(from)(r.by), count: r.count + 1 }
        : { by: setReplace(label)(reaches(there, from))(r.by), count: r.count }
}

/** What leaves either: the fewer labels are added to the more. @type {(a: _Lefts, b: _Lefts) => _Lefts} */
const leftBoth = (a, b) => a.count >= b.count ? toArray(entries(b.by)).reduce((r, [label, from]) => leaving(r, label, from), a)
    : toArray(entries(a.by)).reduce((r, [label, from]) => leaving(r, label, from), b)

/**
 * What some names that a term binds stand for, in what its body is read
 * from: the names and their fields are looked up by name, which their types
 * give, so the rest is not walked.
 *
 * @type {(names: readonly (readonly [string, Type])[], of: (reach: _Reach) => _Reaches, body: _Reaches) => _Reaches}
 */
const standing = (names, of, body) => names.flatMap(([name, type]) => [name, ...pathsOf(name, type)]).reduce(
    /** @type {(r: _Reaches, key: string) => _Reaches} */
    (r, key) => {
        const reach = at(key)(r.by)
        if (reach === null || reach === undefined) { return r }
        return reaches({ by: remove(key)(r.by), count: r.count - 1 }, of(reach))
    },
    body)

/**
 * What the value of a term, or its field at `keys`, is read from, where
 * the value is one that a `let` borrows, and what the values that leave
 * the term for the blocks of `targets` are read from, each at the keys
 * that its block is asked for. A read names the field of a local, and it
 * is followed through the `let`s, the arms and the blocks that end with
 * it, a name that one of those binds standing for what its value is read
 * from. A term of any other kind is read from all that it reads, and so
 * is a parameter of a loop from all that the loop reads.
 *
 * @type {(env: _Env, x: Typed, keys: readonly string[], targets: OrderedMap<_Asked>) => _Reached}
 */
const reached = (env, x, keys, targets) => {
    const [, t] = x
    /** What a name that the term binds for `value` stands for. @type {(name: string, value: Typed, body: _Reaches) => _Reaches} */
    const through = (name, value, body) => standing([[name, value[0]]], reach => reach[0] === name ? reached(env, value, reach[1], targets)[0] : readWhole(env, value), body)
    /** The same in a value and in all that leaves. @type {(name: string, value: Typed, body: _Reached) => _Reached} */
    const throughAll = (name, value, [from, left]) => [through(name, value, from), {
        by: fromEntries(toArray(entries(left.by)).map(([label, f]) => /** @type {const} */ ([label, through(name, value, f)]))),
        count: left.count,
    }]
    /** What leaves the terms whose values are not the term's own. @type {(xs: readonly Typed[]) => _Lefts} */
    const leftIn = xs => xs.reduce(
        /** @type {(r: _Lefts, y: Typed) => _Lefts} */
        (r, y) => leftBoth(r, reached(env, y, [], targets)[1]),
        noLeft)
    switch (t[0]) {
        case 'get': { return [reaching(noReach, [t[1], keys]), noLeft] }
        case 'field': { return reached(env, t[1], [t[2], ...keys], targets) }
        case 'let': {
            const [from, left] = throughAll(t[1], t[2], reached(env, t[3], keys, targets))
            return [from, leftBoth(leftIn([t[2]]), left)]
        }
        case 'match': {
            return t[2].reduce(
                /** @type {(r: _Reached, arm: TypedArm) => _Reached} */
                ([from, left], [, binder, body]) => {
                    const arm = reached(env, body, keys, targets)
                    const [f, l] = binder === null ? arm : throughAll(binder, t[1], arm)
                    return [completes(body) ? reaches(from, f) : from, leftBoth(left, l)]
                },
                [noReach, leftIn([t[1]])])
        }
        case 'block': {
            const [from, left] = reached(env, t[3], keys, setReplace(t[1])(/** @type {_Asked} */ ([true, keys]))(targets))
            const here = at(t[1])(left.by)
            return here === null || here === undefined ? [from, left] : [reaches(from, here), { by: remove(t[1])(left.by), count: left.count - 1 }]
        }
        case 'loop': {
            /** A parameter stands for all that the loop reads. @type {(from: _Reaches) => _Reaches} */
            const outside = from => standing(t[2].map(([k, type]) => /** @type {const} */ ([k, type])), () => readWhole(env, x), from)
            const [from, left] = reached(env, t[3], keys, setReplace(t[1])(/** @type {_Asked} */ ([false, []]))(targets))
            return [outside(from), leftBoth(leftIn(t[2].map(([, , first]) => first)), {
                by: fromEntries(toArray(entries(left.by)).map(([label, f]) => /** @type {const} */ ([label, outside(f)]))),
                count: left.count,
            })]
        }
        case 'br': {
            const asked = at(t[1])(targets)
            const [, left] = reached(env, t[2], [], targets)
            return [noReach, asked === null || asked === undefined || !asked[0] ? left : leaving(left, t[1], reached(env, t[2], asked[1], targets)[0])]
        }
        case 'make': {
            // A field of a product that is made there is read from that field's value, and the rest only leave.
            const [key, ...rest] = keys
            const field = t[1].find(([k]) => k === key)
            if (field === undefined) { return [readWhole(env, x), leftIn(partsIn(t))] }
            const [from, left] = reached(env, field[1], rest, targets)
            return [from, leftBoth(left, leftIn(t[1].flatMap(([k, y]) => k === key ? [] : [y])))]
        }
        default: { return [readWhole(env, x), leftIn(partsIn(t))] }
    }
}

/**
 * A local that borrows what a term gives: it leans on the fields of locals
 * that the value is read from, and on what the products among them lean
 * on, and is found from each of those fields.
 *
 * @type {(env: _Env, e: Typed) => _Local}
 */
const viewOf = (env, e) => {
    const reads = toArray(entries(reached(env, e, [], empty)[0].by)).reduce((r, [key]) => add(r, key), none)
    return ['view', leaning(env, reads), e[0], reads]
}

/** The name that a read of a local or of a field of one names, then the names that it is a field of, innermost first. @type {(t: Term) => readonly string[]} */
const chainOf = t => {
    if (t[0] === 'get') { return [t[1]] }
    assert(t[0] === 'field')
    const outer = chainOf(t[1])
    return [fieldName(outer[0], t[2]), ...outer]
}

/**
 * Whether one of some names is read later through a product that borrows:
 * one that reads the name and is read later, itself or a field of it, or
 * that a product so read later reads in turn. `seen` are the products
 * looked at, each of which is looked at once.
 *
 * @type {(env: _Env, names: readonly string[], live: Names, seen: Names) => readonly [boolean, Names]}
 */
const isReadThrough = (env, names, live, seen) => {
    let done = seen
    for (const z of names) {
        for (const v of list(at(z)(env.leaners) ?? none)) {
            if (!has(done, v)) {
                done = add(done, v)
                const l = localOf(env, v)
                assert(l[0] === 'view')
                const all = [v, ...pathsOf(v, l[2])]
                if (all.some(y => has(live, y))) { return [true, done] }
                const [found, next] = isReadThrough(env, all, live, done)
                if (found) { return [true, next] }
                done = next
            }
        }
    }
    return [false, done]
}

/**
 * Whether a local, which `term` reads and which is of a type, is read after
 * a term: itself, a field of it or what it is a field of, or a product that
 * leans on one of those.
 *
 * @type {(env: _Env, x: string, term: Term, type: Type, live: Names) => boolean}
 */
const isLive = (env, x, term, type, live) => {
    const names = [...chainOf(term), ...pathsOf(x, type)]
    return names.some(y => has(live, y)) || isReadThrough(env, names, live, none)[0]
}

/** The name of the local that a field `key` of the product local `p` is. @type {(p: string, key: string) => string} */
const partOf = fieldName

/**
 * The locals that bind a value of a type to `x`, read as `at`, where it is
 * a field of the product local `root`, outermost first: owned where the type
 * is counted, a product local of its fields where it is a product that holds
 * a counted value, and plain otherwise.
 *
 * @type {(env: _Env, x: string, t: Type, root: string, at: Term) => readonly (readonly [string, _Local])[]}
 */
const partsOf = (env, x, t, root, at) => counted(env, t) ? [[x, ['own', t, [root, at]]]]
    : t[0] === 'product' && holds(env, t) ? [[x, ['parts', t[1].map(([k]) => k)]], ...t[1].flatMap(([k, f]) => partsOf(env, partOf(x, k), f, root, ['field', at, k]))]
    : [[x, ['plain']]]

/**
 * The name of the local that a term names, a `get`'s or a field's of a
 * product local, at any depth, and the term without its types; `null` for
 * any other term.
 *
 * @type {(env: _Env, t: Typed) => readonly [string, Term] | null}
 */
const nameOf = (env, [, t]) => {
    if (t[0] === 'get') { return [t[1], t] }
    if (t[0] !== 'field') { return null }
    const p = nameOf(env, t[1])
    const l = p === null ? undefined : at(p[0])(env.locals)
    return p !== null && l !== undefined && l !== null && l[0] === 'parts' ? [partOf(p[0], t[2]), ['field', p[1], t[2]]] : null
}

/** The local that binds a value of a type, from its initializer: owned, a product that leans on what its initializer reads, or plain. @type {(env: _Env, t: Type, e: Typed) => _Local} */
const bindingOf = (env, t, e) => counted(env, t) ? ['own', t] : holds(env, t) ? viewOf(env, e) : ['plain']

/**
 * Whether a term answers a borrow, which its context copies where it keeps
 * it: a call of a function that lends, a constant or a literal, a local that the
 * function does not own, or a `match` whose arms that complete each answer
 * one or a value of no counted type.
 *
 * @type {(env: _Env, e: Typed) => boolean}
 */
const isLent = (env, [type, t]) => {
    if (!counted(env, type)) { return false }
    switch (t[0]) {
        case 'call': { return signatureOf(env, t[1], t[2]).lends === true }
        case 'get': { return localOf(env, t[1])[0] !== 'own' }
        case 'constant': case 'lit': { return true }
        case 'match': {
            return t[2].every(([, binder, body]) => !completes(body) || !counted(env, body[0]) || isLent(binder === null ? env : bind(env, binder, ['borrow']), body))
        }
        default: { return false }
    }
}

/**
 * The locals that a `let` of `x` binds for its value `e`: a borrow that
 * leans on what the value reads where it is `lent`, a product local, each
 * of whose fields is a local of its own, for a product of a counted value,
 * and otherwise as {@link bindingOf} says.
 *
 * @type {(env: _Env, x: string, e: Typed, lent: boolean) => readonly (readonly [string, _Local])[]}
 */
const localsOf = (env, x, e, lent) => {
    const [t] = e
    return lent ? [[x, viewOf(env, e)]] : t[0] === 'product' && holds(env, t) ? partsOf(env, x, t, x, ['get', x]) : [[x, bindingOf(env, t, e)]]
}

/** A scope with some locals more. @type {(env: _Env, locals: readonly (readonly [string, _Local])[]) => _Env} */
const bindAll = (env, locals) => locals.reduce((r, [k, l]) => bind(r, k, l), env)

/**
 * Whether a term of a product type that holds a counted value gives a value
 * that owns its fields where its context takes it over: one that is made,
 * or a product local or a field of one that owns its fields. A read of any
 * other local or field, and of a field of a value made there, gives a
 * borrow, which a `let` binds as it is.
 *
 * @type {(env: _Env, e: Typed) => boolean}
 */
const isOwning = (env, e) => {
    const [, t] = e
    switch (t[0]) {
        case 'get': { return localOf(env, t[1])[0] === 'parts' }
        case 'field': { return nameOf(env, e) !== null }
        case 'let': {
            const [type] = t[2]
            const lent = isLent(env, t[2]) || (type[0] === 'product' && holds(env, type) && !isOwning(env, t[2]))
            return isOwning(bindAll(env, localsOf(env, t[1], t[2], lent)), t[3])
        }
        case 'match': { return t[2].some(([, binder, body]) => completes(body) && isOwning(binder === null ? env : bind(env, binder, ['borrow']), body)) }
        case 'block': { return isOwning(env, t[3]) }
        default: { return true }
    }
}

/** Whether a `let` borrows its value: a counted value that is lent, or a product that owns no field. @type {(env: _Env, e: Typed) => boolean} */
const isLentTo = (env, e) => isLent(env, e) || (e[0][0] === 'product' && holds(env, e[0]) && !isOwning(env, e))

/** The number of counted values that a value of a type holds. @type {(env: _Env, t: Type) => number} */
const countOf = (env, t) => counted(env, t) ? 1 : t[0] === 'product' ? t[1].reduce((r, [, f]) => r + countOf(env, f), 0) : 0

/** How a value of a type is given where a region takes it: owned, where the type is counted. @type {(env: _Env, t: Type) => _Mode} */
const modeOf = (env, t) => counted(env, t) ? 'take' : 'read'

/** Terms that their context borrows. @type {(ts: readonly Typed[]) => readonly (readonly [Typed, _Mode])[]} */
const reading = ts => ts.map(x => [x, 'read'])

/** Terms that their context takes over. @type {(ts: readonly Typed[]) => readonly (readonly [Typed, _Mode])[]} */
const taking = ts => ts.map(x => [x, 'take'])

/** A copy of a value of a sealed type, which its context owns, or why there is none. @type {(env: _Env, t: Sealed, e: Term, what: string) => Result<Term, string>} */
const dupOf = (env, t, e, what) => {
    const { dup } = defOf(env, t)
    if (dup === undefined) { return no(env, `a copy of ${what} is needed, and ${show(t)} is linear: nothing copies it`) }
    // A type that the module defines is copied on its bits, by the module's own dup.
    return ok(t[1] === env.own ? ['op', 'seal', [['call', 'self', dup, [['op', 'unseal', [e]]]]], t] : ['call', t[1], dup, [e]])
}

/**
 * A copy of what a read of locals and their fields gives, which its context
 * owns: a `dup` of a counted value, and a product of the copies of its
 * fields; a value that holds no counted value as it is.
 *
 * @type {(env: _Env, t: Type, e: Term, what: string) => Result<Term, string>}
 */
const copyOf = (env, t, e, what) => {
    if (counted(env, t)) { return dupOf(env, t, e, what) }
    if (t[0] !== 'product' || !holds(env, t)) { return ok(e) }
    const fields = okList(t[1].map(([k, f]) => copyOf(env, f, ['field', e, k], fieldName(what, k))))
    return fields[0] === 'error' ? fields : ok(['make', t[1].map(([k], j) => /** @type {const} */ ([k, fields[1][Number(j)]]))])
}

/** Whether a term only reads a local or a field of one, at any depth. @type {(t: Term) => boolean} */
const isPath = t => t[0] === 'get' || (t[0] === 'field' && isPath(t[1]))

/** The drop of an owned local, or why there is none. @type {(env: _Env, x: string) => Result<Term, string>} */
const dropOf = (env, x) => {
    const l = localOf(env, x)
    assert(l[0] === 'own')
    const [, t, part] = l
    const { drop } = defOf(env, t)
    if (drop === undefined) { return no(env, `${x} is left over, and ${show(t)} is linear: nothing drops it`) }
    /** @type {Term} */
    const read = part === undefined ? ['get', x] : part[1]
    // A type that the module defines is dropped on its bits, which `release` takes over from the local.
    return ok(t[1] === env.own ? ['call', 'self', drop, [['op', 'release', [read]]]] : ['call', t[1], drop, [read]])
}

/** Terms done in their order, each bound to a new name that nothing reads, then `last`. @type {(env: _Env, terms: readonly Term[], last: Term, n: number) => readonly [Term, number]} */
const chain = (env, terms, last, n) => {
    const [names, n1] = freshMany(env.taken, terms.length, n)
    /** @type {(rest: Term, x: Term, k: number) => Term} */
    const link = (rest, x, k) => ['let', names[Number(k)], x, rest]
    return [terms.reduceRight(link, last), n1]
}

/**
 * A term, then the drops of the owned locals `names`, the term's value kept
 * by a new local meanwhile.
 *
 * @type {(env: _Env, term: Term, names: readonly string[], n: number) => Result<readonly [Term, number], string>}
 */
const after = (env, term, names, n) => {
    if (names.length === 0) { return ok([term, n]) }
    const drops = okList(names.map(x => dropOf(env, x)))
    if (drops[0] === 'error') { return drops }
    const [r, n1] = fresh(env.taken, n)
    const [rest, n2] = chain(env, drops[1], ['get', r], n1)
    return ok([['let', r, term, rest], n2])
}

// the first pass: temporaries

/**
 * A new name for each of some parts but those that `kept` says need none,
 * `null` for those, and the number after the last new name.
 *
 * @type {<T>(env: _Env, parts: readonly T[], kept: (x: T, k: number) => boolean, n: number) => readonly [readonly (string | null)[], number]}
 */
const namesFor = (env, parts, kept, n) => {
    // most terms need no name for any part
    if (parts.every(kept)) { return [parts.map(() => null), n] }
    /** @type {List<string | null>} */
    let names = null
    let m = n
    let k = 0
    for (const x of parts) {
        if (kept(x, k)) {
            names = concat(names)([null])
        } else {
            const [y, m1] = fresh(env.taken, m)
            names = concat(names)([y])
            m = m1
        }
        k = k + 1
    }
    return [toArray(names), m]
}

/**
 * A term of parts, those up to the `last` that do something each bound to a
 * new local around it, in their order, so that they are done before it:
 * `make` writes the term from its parts, each so bound one a `get` of its
 * local.
 *
 * @type {(env: _Env, type: Type, parts: readonly Typed[], last: number, n: number, make: (parts: readonly Typed[]) => TypedTerm) => readonly [Typed, number]}
 */
const settle = (env, type, parts, last, n, make) => {
    // A part that `code_at` makes is bound as its index, and the code made again in place, so that it stays
    // where the checker lets it be.
    /** @type {(x: Typed) => Typed} */
    const inner = x => x[1][0] === 'op' && x[1][1] === 'code_at' ? x[1][2][0] : x
    const [names, n1] = namesFor(env, parts, (x, k) => k > last || isSimple(env, inner(x)), n)
    /** @type {Typed} */
    const term = [type, make(parts.map((x, k) => {
        const y = names[Number(k)]
        if (y === null) { return x }
        const i = inner(x)
        return i === x ? [x[0], ['get', y]] : [x[0], ['op', 'code_at', [[i[0], ['get', y]]]]]
    }))]
    /** @type {(body: Typed, y: string | null, k: number) => Typed} */
    const wrap = (body, y, k) => y === null ? body : [type, ['let', y, inner(parts[Number(k)]), body]]
    return [names.reduceRight(wrap, term), n1]
}

/** A term that nothing leaves. @type {_Exits} */
const stays = { labels: none, throws: false }

/** How either of two terms may be left. @type {(a: _Exits, b: _Exits) => _Exits} */
const orExits = (a, b) => a === stays ? b : b === stays ? a : { labels: either(a.labels, b.labels), throws: a.throws || b.throws }

/** What leaves any of some terms. @type {(exits: readonly _Exits[]) => _Exits} */
const anyOf = exits => exits.reduce(orExits, stays)

/**
 * The last of some parts that may leave the term that they make, by a `br` out of it, or `-1`, from how each
 * may be left. Where the term holds its parts in locals before it drops, a `br` or a call that answers `never`,
 * so is the last one that may throw: the parts before it are then in locals, which its throw drops.
 *
 * @type {(exits: readonly _Exits[], held: boolean) => number}
 */
const lastLeaving = (exits, held) => exits.findLastIndex(e => e.labels.size > 0 || (held && e.throws))

/** The greater of two indices. @type {(a: number, b: number) => number} */
const later = (a, b) => a > b ? a : b

/**
 * A call, its temporaries named: each argument that its parameter borrows,
 * of a sealed type and no value already, and each argument that may leave
 * the call, and every argument before the last of those that does
 * something, bound to a new local around the call.
 *
 * @type {(env: _Env, type: Type, module: string, name: string, args: readonly Typed[], exits: readonly _Exits[], n: number) => readonly [Typed, number]}
 */
const namedCall = (env, type, module, name, args, exits, n) => {
    const { params } = signatureOf(env, module, name)
    const lent = args.map((x, k) => !isOwn(params[Number(k)]) && counted(env, x[0]) && !isSimple(env, x))
    return settle(env, type, args, later(lent.lastIndexOf(true), lastLeaving(exits, equal(type, never))), n, xs => ['call', module, name, xs])
}

/** How no term may be left. @type {readonly _Exits[]} */
const noExits = []

/**
 * Each of some terms, its temporaries named, with how each may be left.
 *
 * @type {(name: _Name, env: _Env, ts: readonly Typed[], n: number) => readonly [readonly Typed[], number, readonly _Exits[]]}
 */
const namedEach = (name, env, ts, n) => {
    // most terms have a part or two, which need no list
    if (ts.length === 0) { return [[], n, noExits] }
    if (ts.length === 1) {
        const [y, m1, e] = name(env, ts[0], n)
        return [[y], m1, [e]]
    }
    if (ts.length === 2) {
        const [y0, m0, e0] = name(env, ts[0], n)
        const [y1, m1, e1] = name(env, ts[1], m0)
        return [[y0, y1], m1, [e0, e1]]
    }
    /** @type {List<Typed>} */
    let done = null
    /** @type {List<_Exits>} */
    let exits = null
    let m = n
    for (const x of ts) {
        const [y, m1, e] = name(env, x, m)
        done = concat(done)([y])
        exits = concat(exits)([e])
        m = m1
    }
    return [toArray(done), m, toArray(exits)]
}

/** A term that a call which answers `never` leaves, as a throw does. @type {_Exits} */
const thrown = { labels: none, throws: true }

/** @type {_Name} */
const named = (env, typed, n) => {
    const [type, t] = typed
    /** @type {(ts: readonly Typed[], m: number) => readonly [readonly Typed[], number, readonly _Exits[]]} */
    const each = (ts, m) => namedEach(named, env, ts, m)
    switch (t[0]) {
        case 'let': {
            const [[e, body], n1, exits] = each([t[2], t[3]], n)
            return [[type, ['let', t[1], e, body]], n1, anyOf(exits)]
        }
        case 'op': {
            const [args, n1, exits] = each(t[2], n)
            return [[type, ['op', t[1], args]], n1, anyOf(exits)]
        }
        case 'call': {
            const [args, n1, exits] = each(t[3], n)
            const [r, n2] = namedCall(env, type, t[1], t[2], args, exits, n1)
            return [r, n2, equal(type, never) ? orExits(anyOf(exits), thrown) : anyOf(exits)]
        }
        case 'call_ref': {
            const of = t[1][0]
            assert(of[0] === 'code', of)
            // The callee first, then the arguments, as the checker and the emitter do.
            const [parts, n1, exits] = each([t[1], ...t[2]], n)
            const lent = t[2].map((x, k) => of[1][Number(k)][0] !== 'own' && counted(env, x[0]) && !isSimple(env, x))
            const arg = lent.lastIndexOf(true)
            const [r, n2] = settle(env, type, parts, later(arg < 0 ? -1 : arg + 1, lastLeaving(exits, equal(type, never))), n1,
                xs => ['call_ref', xs[0], xs.slice(1)])
            return [r, n2, equal(type, never) ? orExits(anyOf(exits), thrown) : anyOf(exits)]
        }
        case 'make': {
            // A field that may leave the product, by a `br` or a throw, and each before it that does something, is
            // bound to a new local around it, so that what the fields before it own is in locals, which the exit drops.
            const [xs, n1, exits] = each(t[1].map(([, x]) => x), n)
            const [r, n2] = settle(env, type, xs, lastLeaving(exits, true), n1, ys => ['make', t[1].map(([k], j) => [k, ys[Number(j)]])])
            return [r, n2, anyOf(exits)]
        }
        case 'field': {
            const [[e], n1, exits] = each([t[1]], n)
            // A product that is computed there and holds a counted value is bound to a local first, which owns
            // what the product does or borrows it, so that nothing that it holds is dropped before the field is
            // read, and what is left of it is dropped after.
            if (pathOf(e[1]) === null && e[1][0] !== 'get' && holds(env, e[0])) {
                const [y, n2] = fresh(env.taken, n1)
                return [[type, ['let', y, e, [type, ['field', [e[0], ['get', y]], t[2]]]]], n2, anyOf(exits)]
            }
            /** @type {Typed} */
            const read = [type, ['field', e, t[2]]]
            // A product of a counted value that is a field of a value made there is bound to a local, which
            // borrows it, so that a context that takes it over copies it from the local.
            if (type[0] !== 'product' || !holds(env, type) || pathOf(read[1]) !== null) { return [read, n1, anyOf(exits)] }
            const [y, n2] = fresh(env.taken, n1)
            return [[type, ['let', y, read, [type, ['get', y]]]], n2, anyOf(exits)]
        }
        case 'variant': {
            const [[e], n1, exits] = each([t[3]], n)
            return [[type, ['variant', t[1], t[2], e]], n1, anyOf(exits)]
        }
        case 'match': {
            const [[e, ...bodies], n1, exits] = each([t[1], ...t[2].map(([, , body]) => body)], n)
            /** @type {readonly TypedArm[]} */
            const arms = t[2].map(([variants, binder, , written], k) => [variants, binder, bodies[Number(k)], written])
            if (!counted(env, e[0]) || isSimple(env, e)) { return [[type, ['match', e, arms]], n1, anyOf(exits)] }
            const [y, n2] = fresh(env.taken, n1)
            return [[type, ['let', y, e, [type, ['match', [e[0], ['get', y]], arms]]]], n2, anyOf(exits)]
        }
        case 'block': {
            const [[body], n1, [exits]] = each([t[3]], n)
            return [[type, ['block', t[1], t[2], body]], n1, { labels: without(exits.labels, t[1]), throws: exits.throws }]
        }
        case 'loop': {
            const [firsts, n1, exits] = each(t[2].map(([, , first]) => first), n)
            const [[body], n2, inner] = each([t[3]], n1)
            const [r, n3] = settle(env, type, firsts, lastLeaving(exits, false), n2, xs => ['loop', t[1], t[2].map(([k, x], j) => [k, x, xs[Number(j)]]), body])
            const all = anyOf([...exits, ...inner])
            return [r, n3, { labels: without(all.labels, t[1]), throws: all.throws }]
        }
        case 'br': {
            const [of, v] = t[2]
            /** @type {_Exits} */
            const out = { labels: of_([t[1]]), throws: false }
            if (v[0] !== 'make') {
                const [[e], n1, exits] = each([t[2]], n)
                return [[type, ['br', t[1], e]], n1, orExits(anyOf(exits), out)]
            }
            // The fields of a product that a `br` gives are bound around the `br`, not around the product.
            const [fields, n1, exits] = each(v[1].map(([, x]) => x), n)
            const [r, n2] = settle(env, type, fields, lastLeaving(exits, true), n1, xs => ['br', t[1], [of, ['make', v[1].map(([k], j) => [k, xs[Number(j)]])]]])
            return [r, n2, orExits(anyOf(exits), out)]
        }
        default: { return [typed, n, stays] }
    }
}

// the second pass: ownership

/**
 * Terms that give values, written in their order, each as its mode says,
 * from the owned locals that the one before leaves, while what the ones
 * after it read, and `live`, is read later.
 *
 * @type {(go: _Go, env: _Env, items: readonly (readonly [Typed, _Mode])[], owned: Row, live: Names, n: number) => Result<_Steps, string>}
 */
const sequence = (go, env, items, owned, live, n) => {
    // what is read after each item: `live`, and what the items after it read, found from the last one back
    /** @type {_Later} */
    const laters = items.reduceRight(
        /** @type {(rest: _Later, item: readonly [Typed, _Mode]) => _Later} */
        (rest, [y]) => ({ live: rest.live, after: rest, next: either(rest.next, free(env, y)) }),
        { live, after: null, next: live })
    let o = owned
    let m = n
    /** @type {_Later | null} */
    let later = laters
    /** @type {List<Term>} */
    let terms = null
    for (const [x, mode] of items) {
        // `later` is of this item on: what is read after the item is what is read from the next one on
        /** @type {_Later} */
        const rest = assertNotNullish(assertNotNullish(later).after)
        const r = go(env, x, mode, o, rest.next, m)
        if (r[0] === 'error') { return r }
        terms = concat(terms)([r[1].term])
        o = r[1].owned
        m = r[1].n
        later = rest
    }
    return ok({ terms: toArray(terms), owned: o, n: m })
}

/**
 * A `get`, or a field of a product local, `term` the read of the local `x`:
 * a local of no sealed type, or one that its context borrows, as it is; an
 * owned local at its last use, where its context takes it over, moved; and
 * anywhere else that its context takes it over, a copy. A product local
 * that its context takes over moves whole at its last use, where it still
 * owns every field, and is a product of its fields, each so taken, otherwise.
 *
 * @type {(env: _Env, type: Type, x: string, term: Term, mode: _Mode, owned: Row, live: Names, n: number) => Result<_Step, string>}
 */
const getStep = (env, type, x, term, mode, owned, live, n) => {
    const local = localOf(env, x)
    if (local[0] === 'parts' && mode === 'take' && type[0] === 'product') {
        // At its last use with every field still owned, the product moves whole, each of its fields found by its name.
        if (!isLive(env, x, term, type, live)) {
            const fields = pathsOf(x, type).filter(y => holding(owned, y))
            if (fields.length === countOf(env, type)) { return ok({ term, owned: fields.reduce(take, owned), n }) }
        }
        let o = owned
        let m = n
        /** @type {List<readonly [string, Term]>} */
        let fields = null
        for (const [k, f] of type[1]) {
            const r = getStep(env, f, partOf(x, k), ['field', term, k], mode, o, live, m)
            if (r[0] === 'error') { return r }
            o = r[1].owned
            m = r[1].n
            fields = concat(fields)([[k, r[1].term]])
        }
        return ok({ term: ['make', toArray(fields)], owned: o, n: m })
    }
    if (mode === 'read' || !holds(env, type)) { return ok({ term, owned, n }) }
    if (holding(owned, x) && !isLive(env, x, term, type, live)) { return ok({ term, owned: take(owned, x), n }) }
    // A product local that borrows its fields is copied field by field where its context takes it over.
    const d = copyOf(env, type, term, x)
    return d[0] === 'error' ? d : ok({ term: d[1], owned, n })
}

/**
 * A `let`: its value taken over, so that the local owns it where it is of a
 * sealed type, then the body, after whose value the local is dropped where
 * the body did not consume it. A value that is lent is bound as it is, a
 * borrow that leans on what it reads, which nothing drops and its uses copy
 * where they keep it.
 *
 * @type {(go: _Go, env: _Env, x: string, e: Typed, body: Typed, mode: _Mode, owned: Row, live: Names, n: number) => Result<_Step, string>}
 */
const letStep = (go, env, x, e, body, mode, owned, live, n) => {
    // A product that only reads what a local or a field holds is borrowed, as a counted value that is lent is.
    const lent = isLentTo(env, e)
    const v = go(env, e, lent ? 'read' : 'take', owned, either(live, unbound(free(env, body), x, e[0])), n)
    if (v[0] === 'error') { return v }
    const { term: init, owned: o1, n: n1 } = v[1]
    const locals = localsOf(env, x, e, lent)
    const inner = bindAll(env, locals)
    const mine = locals.flatMap(([k, l]) => l[0] === 'own' ? [k] : [])
    const b = go(inner, body, mode, mine.reduce(put, o1), live, n1)
    if (b[0] === 'error') { return b }
    const { term: rest, owned: o2, n: n2 } = b[1]
    const left = mine.filter(k => holding(o2, k))
    if (!completes(body) || left.length === 0) { return ok({ term: ['let', x, init, rest], owned: o2, n: n2 }) }
    const d = after(inner, rest, left, n2)
    return d[0] === 'error' ? d : ok({ term: ['let', x, init, d[1][0]], owned: left.reduce(take, o2), n: d[1][1] })
}

/**
 * A `match`: its operand lent to each arm that names it, whose name borrows
 * it, so that such an arm moves no local that the operand reads; then each
 * arm, from what the operand leaves, and each arm that completes drops what
 * another consumed. An arm that names no operand borrows nothing of it, so
 * it may move what the operand read, as the arms of an `if` do.
 *
 * @type {(go: _Go, env: _Env, mode: _Mode, operand: Typed, arms: readonly TypedArm[], owned: Row, live: Names, n: number) => Result<_Step, string>}
 */
const matchStep = (go, env, mode, operand, arms, owned, live, n) => {
    const later = arms.reduce((r, [, binder, body]) => either(r, binder === null ? free(env, body) : unbound(free(env, body), binder, operand[0])), live)
    const o = go(env, operand, 'read', owned, later, n)
    if (o[0] === 'error') { return o }
    const { term: e, owned: from, n: n1 } = o[1]
    const inside = either(live, free(env, operand))
    /** @type {List<readonly [TypedArm, _Step]>} */
    let walked = null
    let m = n1
    for (const arm of arms) {
        const [, binder, body] = arm
        const r = binder === null ? go(env, body, mode, from, live, m) : go(bind(env, binder, ['borrow']), body, mode, from, inside, m)
        if (r[0] === 'error') { return r }
        walked = concat(walked)([[arm, r[1]]])
        m = r[1].n
    }
    const steps = toArray(walked)
    // An arm that completes leaves what the operand left but what it consumed, which is what it took since.
    const open = steps.flatMap(([[, , body], s]) => completes(body) ? [s.owned] : [])
    const consumed = open.length < 2 ? none : open.reduce((r, o1) => changedSince(o1, from).reduce((r1, x) => holding(from, x) && !holding(o1, x) ? add(r1, x) : r1, r), none)
    const left = open.length === 0 ? from : open.length === 1 ? open[0] : list(consumed).reduce(take, from)
    /** @type {List<readonly [readonly string[] | null, string | null, Term]>} */
    let written = null
    for (const [[, binder, body, w], s] of steps) {
        // what another arm consumed and this one has not, in the order in which the locals came
        const d = completes(body) ? after(env, s.term, among(s.owned, consumed), m) : ok([s.term, m])
        if (d[0] === 'error') { return d }
        written = concat(written)([[w, binder, d[1][0]]])
        m = d[1][1]
    }
    return ok({ term: ['match', e, toArray(written)], owned: left, n: m })
}

/**
 * A `loop`: the first values, taken over, so that each parameter of a
 * sealed type owns its value; then the body, a region of its own, which the
 * locals around it are lent to, after whose value what is left of the
 * parameters is dropped.
 *
 * @type {(go: _Go, env: _Env, mode: _Mode, label: string, params: readonly (readonly [string, Type, Typed])[], body: Typed, owned: Row, live: Names, n: number) => Result<_Step, string>}
 */
const loopStep = (go, env, mode, label, params, body, owned, live, n) => {
    /** @type {readonly (readonly [Typed, _Mode])[]} */
    const items = params.map(([, , first]) => [first, 'take'])
    const r = sequence(go, env, items, owned, either(live, params.reduce((names, [k, type]) => unbound(names, k, type), free(env, body))), n)
    if (r[0] === 'error') { return r }
    const { terms, owned: o, n: n1 } = r[1]
    const inner = entered(params.reduce((x, [k, t, first]) => bind(x, k, bindingOf(env, t, first)), env), label, o, ['loop', params.map(([, x]) => modeOf(env, x))])
    const b = go(inner, body, mode, rowOf(params.flatMap(([k, x]) => counted(env, x) ? [k] : [])), live, n1)
    if (b[0] === 'error') { return b }
    const { term: rest, owned: o2, n: n2 } = b[1]
    const d = completes(body) ? after(inner, rest, inOrder(o2), n2) : ok([rest, n2])
    if (d[0] === 'error') { return d }
    /** @type {readonly LoopParamOf<Term>[]} */
    const firsts = params.map(([k, x], j) => [k, x, terms[Number(j)]])
    return ok({ term: ['loop', label, firsts, d[1][0]], owned: o, n: d[1][1] })
}

/** The next values of a repeat, which the checker writes as a `make` of the loop's parameters in their order. @type {(t: Typed) => readonly (readonly [string, Typed])[]} */
const repeatOf = ([, t]) => {
    assert(t[0] === 'make')
    return t[1]
}

/** Whether a term is a value that no drop changes: a local or a literal. @type {(t: Term) => boolean} */
const isValue = t => t[0] === 'get' || t[0] === 'lit' || t[0] === 'constant' || t[0] === 'code'

/**
 * The terms of a step that drops before it leaves, each held by a new local
 * meanwhile unless it is a value: the terms to use after the drops, the
 * `let`s that hold them, and the number after the new names. A code that
 * `code_at` makes is held as its index and made again in place, so that it
 * stays where the checker lets it be: called, or given to an import that the checker allows.
 *
 * @type {(env: _Env, terms: readonly Term[], n: number) => readonly [readonly Term[], (rest: Term) => Term, number]}
 */
const holdAll = (env, terms, n) => {
    /** @type {(x: Term) => Term} */
    const inner = x => x[0] === 'op' && x[1] === 'code_at' ? x[2][0] : x
    const [names, n1] = namesFor(env, terms, x => isValue(inner(x)), n)
    const held = terms.map((x, j) => {
        const y = names[Number(j)]
        if (y === null) { return x }
        /** @type {Term} */
        const g = ['get', y]
        // `go` gives each code_at the code type that it makes.
        if (x[0] !== 'op' || x[1] !== 'code_at') { return g }
        return /** @type {Term} */ (['op', 'code_at', [g], assertNotNullish(x[3])])
    })
    /** @type {(rest: Term) => Term} */
    const lets = rest => names.reduceRight(
        /** @type {(r: Term, y: string | null, j: number) => Term} */
        (r, y, j) => y === null ? r : ['let', y, inner(terms[Number(j)]), r],
        rest)
    return [held, lets, n1]
}

/**
 * A `br`: its values, taken over where the label owns them, then the drops
 * of what the regions that it leaves own, each value held by a new local
 * meanwhile, then the transfer. A `br` to a loop gives each parameter its
 * next value, and to a block or to `return` one value.
 *
 * @type {(go: _Go, env: _Env, label: string, value: Typed, owned: Row, n: number) => Result<_Step, string>}
 */
const brStep = (go, env, label, value, owned, n) => {
    const frame = assertNotNullish(at(label)(env.labels))
    const { target } = frame
    const next = target[0] === 'loop' ? repeatOf(value) : []
    /** @type {readonly (readonly [Typed, _Mode])[]} */
    const items = target[0] === 'loop' ? next.map(([, x], j) => [x, target[1][Number(j)]]) : [[value, target[1]]]
    const r = sequence(go, env, items, owned, none, n)
    if (r[0] === 'error') { return r }
    const { terms, owned: o, n: n1 } = r[1]
    /** @type {(xs: readonly Term[]) => Term} */
    const transfer = xs => ['br', label, target[0] === 'loop' ? ['make', next.map(([f], j) => [f, xs[Number(j)]])] : xs[0]]
    const leaving = [...inOrder(o), ...ownedWithin(env, frame.depth)]
    if (leaving.length === 0) { return ok({ term: transfer(terms), owned: o, n: n1 }) }
    const drops = okList(leaving.map(x => dropOf(env, x)))
    if (drops[0] === 'error') { return drops }
    const [held, lets, n2] = holdAll(env, terms, n1)
    const [exit, n3] = chain(env, drops[1], transfer(held), n2)
    return ok({ term: lets(exit), owned: o, n: n3 })
}

/**
 * The owned locals among `all` that a call which answers `never` does not
 * borrow: none that an argument that it borrows reads or leans on, and no
 * field of one, since a borrow of a product leans on the fields that the
 * product owns.
 *
 * @type {(env: _Env, all: readonly string[], lent: Names) => readonly string[]}
 */
const unlent = (env, all, lent) => {
    const borrowed = leaning(env, lent)
    if (borrowed.size === 0) { return all }
    return all.filter(x => {
        const l = localOf(env, x)
        // an owned field is read by its name and by the names of the products that it is in
        const names = l[0] === 'own' && l[2] !== undefined ? chainOf(l[2][1]) : [x]
        return !names.some(y => has(borrowed, y))
    })
}

/**
 * A call that answers `never`, as a throw does: it never returns, so what
 * the function owns would be abandoned. Its arguments, then the drops of
 * what the function owns but what the call borrows, each argument held by
 * a new local meanwhile, then the call, so that a throw leaves nothing
 * behind but the value that it takes over
 * ([slice 7's choice 4](../todo/slices.md#decisions-for-slice-7-2026-11-15)).
 *
 * @type {(env: _Env, module: string, name: string, args: readonly Term[], lent: Names, owned: Row, n: number) => Result<_Step, string>}
 */
const failStep = (env, module, name, args, lent, owned, n) => {
    const all = [...inOrder(owned), ...ownedWithin(env, -1)]
    const leaving = unlent(env, all, lent)
    if (leaving.length === 0) { return ok({ term: ['call', module, name, args], owned, n }) }
    const drops = okList(leaving.map(x => dropOf(env, x)))
    if (drops[0] === 'error') { return drops }
    const [held, lets, n1] = holdAll(env, args, n)
    const [exit, n2] = chain(env, drops[1], ['call', module, name, held], n1)
    return ok({ term: lets(exit), owned, n: n2 })
}

/** @type {_Go} */
const go = (env, typed, mode, owned, live, n) => {
    const [type, t] = typed
    switch (t[0]) {
        case 'get': { return getStep(env, type, t[1], t, mode, owned, live, n) }
        case 'let': { return letStep(go, env, t[1], t[2], t[3], mode, owned, live, n) }
        case 'op': {
            // `release` takes its operand over, as a slot function's store writes it; every other operation reads.
            const r = sequence(go, env, t[1] === 'release' ? taking(t[2]) : reading(t[2]), owned, live, n)
            if (r[0] === 'error') { return r }
            const { terms, owned: o, n: n1 } = r[1]
            /** @type {Term} */
            // `as` opens to an int only; the checker refuses branding into a closed brand.
            const term = (type[0] === 'int' && t[1] === 'trunc_sat') || (type[0] === 'sealed' && t[1] === 'seal') || (type[0] === 'code' && t[1] === 'code_at') || (type[0] === 'int' && t[1] === 'as') ? ['op', t[1], terms, type] : ['op', t[1], terms]
            return ok({ term, owned: o, n: n1 })
        }
        case 'call': {
            const [, module, name, args] = t
            const { params } = signatureOf(env, module, name)
            // An `own` parameter takes its argument over, and so does a store of a `release`, which a slot function writes.
            /** @type {(x: Typed, k: number) => boolean} */
            const takes = (x, k) => isOwn(params[Number(k)]) || (x[1][0] === 'op' && x[1][1] === 'release')
            /** @type {readonly (readonly [Typed, _Mode])[]} */
            const items = args.map((x, k) => [x, takes(x, k) ? 'take' : 'read'])
            const lent = args.reduce((r, x, k) => takes(x, k) ? r : either(r, free(env, x)), none)
            const r = sequence(go, env, items, owned, either(live, lent), n)
            if (r[0] === 'error') { return r }
            const { terms, owned: o, n: n1 } = r[1]
            if (!completes(typed)) { return failStep(env, module, name, terms, lent, o, n1) }
            /** @type {Term} */
            const made = ['call', module, name, terms]
            // A function that lends answers a borrow, which a context that takes it over copies.
            if (mode === 'read' || !counted(env, type) || signatureOf(env, module, name).lends !== true) { return ok({ term: made, owned: o, n: n1 }) }
            const d = dupOf(env, type, made, `${module}.${name}`)
            return d[0] === 'error' ? d : ok({ term: d[1], owned: o, n: n1 })
        }
        case 'call_ref': {
            const of = t[1][0]
            assert(of[0] === 'code', of)
            const params = of[1]
            /** @type {readonly (readonly [Typed, _Mode])[]} */
            const items = [[t[1], 'read'], ...t[2].map((x, k) => /** @type {const} */ ([x, params[Number(k)][0] === 'own' ? 'take' : 'read']))]
            const lent = t[2].reduce((r, x, k) => params[Number(k)][0] === 'own' ? r : either(r, free(env, x)), none)
            const r = sequence(go, env, items, owned, either(live, lent), n)
            if (r[0] === 'error') { return r }
            const { terms, owned: o, n: n1 } = r[1]
            const c = terms[0]
            const args = terms.slice(1)
            // A call_ref that answers never drops what the function owns, as a failing call does.
            if (!completes(typed)) {
                const all = [...inOrder(o), ...ownedWithin(env, -1)]
                const leaving = unlent(env, all, lent)
                if (leaving.length !== 0) {
                    const drops = okList(leaving.map(x => dropOf(env, x)))
                    if (drops[0] === 'error') { return drops }
                    const [held, lets, n2] = holdAll(env, [c, ...args], n1)
                    const [exit, n3] = chain(env, drops[1], ['call_ref', held[0], held.slice(1)], n2)
                    return ok({ term: lets(exit), owned: o, n: n3 })
                }
            }
            return ok({ term: ['call_ref', c, args], owned: o, n: n1 })
        }
        case 'make': {
            // A product that its context takes over takes its fields over, and one that it borrows borrows them.
            const r = sequence(go, env, (mode === 'take' ? taking : reading)(t[1].map(([, x]) => x)), owned, live, n)
            if (r[0] === 'error') { return r }
            const { terms, owned: o, n: n1 } = r[1]
            /** @type {readonly (readonly [string, Term])[]} */
            const fields = t[1].map(([k], j) => [k, terms[Number(j)]])
            return ok({ term: ['make', fields], owned: o, n: n1 })
        }
        case 'field': {
            // A field of a product local is a local of its own.
            const part = nameOf(env, typed)
            if (part !== null) { return getStep(env, type, part[0], part[1], mode, owned, live, n) }
            const r = go(env, t[1], 'read', owned, live, n)
            if (r[0] === 'error') { return r }
            const { term: e, owned: o, n: n1 } = r[1]
            /** @type {Term} */
            const read = ['field', e, t[2]]
            if (mode === 'read' || !holds(env, type)) { return ok({ term: read, owned: o, n: n1 }) }
            // A product that is a field of a value that is made there is bound first, so it is read from a local.
            if (!counted(env, type) && !isPath(read)) { return no(env, `a product that is the field ${t[2]} of a value that is not a local's is taken over: bind it first`) }
            const d = copyOf(env, type, read, `field ${t[2]}`)
            return d[0] === 'error' ? d : ok({ term: d[1], owned: o, n: n1 })
        }
        case 'variant': {
            const r = go(env, t[3], 'read', owned, live, n)
            return r[0] === 'error' ? r : ok({ term: ['variant', t[1], t[2], r[1].term], owned: r[1].owned, n: r[1].n })
        }
        case 'match': { return matchStep(go, env, mode, t[1], t[2], owned, live, n) }
        case 'block': {
            const [, label, x, body] = t
            const r = go(entered(env, label, owned, ['block', mode]), body, mode, noRow, live, n)
            return r[0] === 'error' ? r : ok({ term: ['block', label, x, r[1].term], owned, n: r[1].n })
        }
        case 'loop': { return loopStep(go, env, mode, t[1], t[2], t[3], owned, live, n) }
        case 'br': { return brStep(go, env, t[1], t[2], owned, n) }
        default: {
            // A literal and a constant, which nothing drops: copied where the context takes the value over.
            if (!counted(env, type) || mode === 'read') { return ok({ term: t, owned, n }) }
            const d = dupOf(env, type, t, t[0] === 'constant' ? `${t[1]}.${t[2]}` : quote(`${t[2]}`))
            return d[0] === 'error' ? d : ok({ term: d[1], owned, n })
        }
    }
}

// functions and modules

/**
 * A function's owned stage: its temporaries named, then its body written
 * from its `own` parameters of a sealed type, which it owns, and what is
 * left of them dropped after the body's value.
 *
 * @type {(functions: OrderedMap<Signature>, imports: OrderedMap<Interface>, own: string | null, guarded: readonly string[]) => (entry: readonly [string, FunctionOf<Typed>]) => Result<readonly [string, FunctionOf<Term>], string>}
 */
const lifetimeFn = (functions, imports, own, guarded) => ([fn, { params, result, body, inline, counts, slot, root, lends, extractsCodeUnits }]) => {
    /** @type {readonly (readonly [string, _Local])[]} */
    const locals = params.map(p => {
        const [k, t] = p
        return [k, t[0] !== 'sealed' || isCopy(defIn(imports, t), t) ? ['plain'] : isOwn(p) ? ['own', t] : ['borrow']]
    })
    // A function that lends answers a borrow, which its caller copies where it keeps it,
    // whether its body ends with the value or a `br` to `return` gives it.
    /** @type {_Mode} */
    const mode = lends === true ? 'read' : 'take'
    /** @type {_Env} */
    const outside = { fn, functions, imports, own, guarded, taken: boundIn(of(params.map(([k]) => k)), body), locals: fromEntries(locals), frames: null, labels: empty, free: noRefs, leaners: empty }
    const env = entered(outside, 'return', noRow, ['return', mode])
    const odd = list(env.taken).find(x => !isLocalName(x))
    if (odd !== undefined) { return error(notLocal(fn, odd)) }
    const [plain, n] = named(env, body, 0)
    const r = go({ ...env, free: freeIn(noRefs, plain)[1] }, plain, mode, rowOf(locals.flatMap(([k, l]) => l[0] === 'own' ? [k] : [])), none, n)
    if (r[0] === 'error') { return r }
    const { term, owned, n: n1 } = r[1]
    const d = completes(plain) ? after(env, term, inOrder(owned), n1) : ok([term, n1])
    // The hint stays: the emitter copies a hook hinted `always`, whose calls this pass writes.
    // `counts` stays too (from the typed function, or the plain module if a prior
    // check stripped it): a linked Heap.alloc that counts `new` must still, so a
    // seal of its bits remains valid ([crossing.md](../../../doc/sasha-gil/ir/crossing.md) H3d).
    const kept = counts ?? at(fn)(functions)?.counts
    // `root` stays as `counts` does: a linked Heap's root table keeps the mark that a slot function's forms read.
    const rooted = root ?? at(fn)(functions)?.root
    // `extractsCodeUnits` stays: the owned-stage check still needs the mark for `code_unit_of`.
    return d[0] === 'error' ? d : ok([fn, {
        params,
        result,
        body: d[1][0],
        ...(inline === undefined ? {} : { inline }),
        ...(kept === undefined ? {} : { counts: kept }),
        ...(slot === undefined ? {} : { slot }),
        ...(rooted === undefined ? {} : { root: rooted }),
        ...(lends === undefined ? {} : { lends }),
        ...(extractsCodeUnits === undefined ? {} : { extractsCodeUnits }),
    }])
}

/**
 * A constant's owned stage: its temporaries named, then its term written
 * from no owned local, so that the constant owns its value.
 *
 * @type {(functions: OrderedMap<Signature>, imports: OrderedMap<Interface>, own: string | null, late: readonly string[]) => (entry: readonly [string, ConstantOf<Typed>]) => Result<readonly [string, ConstantOf<Term>], string>}
 */
const lifetimeConstant = (functions, imports, own, late) => ([fn, { type, value, guarded }]) => {
    /** @type {_Env} */
    const env = { fn, functions, imports, own, guarded: late, taken: boundIn(none, value), locals: empty, frames: null, labels: empty, free: noRefs, leaners: empty }
    const odd = list(env.taken).find(x => !isLocalName(x))
    if (odd !== undefined) { return error(notLocal(fn, odd)) }
    const [plain, n] = named(env, value, 0)
    const r = go({ ...env, free: freeIn(noRefs, plain)[1] }, plain, 'take', noRow, none, n)
    return r[0] === 'error' ? r : ok([fn, { type, value: r[1].term, ...(guarded === true ? { guarded } : {}) }])
}

/**
 * A module's owned stage, from its plain stage: each constant and each
 * function with the `dup` and the `drop` of each sealed type's interface
 * written in, or why the checker refuses the plain stage, or the pass a
 * value of a linear type that it would have to copy or drop. The
 * [checker](../check/module.f.js) then takes the answer, and checks its
 * owned stage.
 *
 * @type {(m: Module) => Result<Module, string>}
 */
export const lifetime = m => {
    const typed = checkPlain(m)
    if (typed[0] === 'error') { return typed }
    const functions = fromEntries(m.functions)
    const imports = fromEntries(interfacesOf(m))
    const late = typed[1].constants.flatMap(([k, c]) => c.guarded === true ? [k] : [])
    const constants = okList(typed[1].constants.map(lifetimeConstant(functions, imports, definedBy(m), late)))
    if (constants[0] === 'error') { return constants }
    const written = okList(typed[1].functions.map(lifetimeFn(functions, imports, definedBy(m), late)))
    return written[0] === 'error' ? written : ok({ imports: m.imports, ...(m.defines === undefined ? {} : { defines: m.defines }), constants: constants[1], functions: written[1], exports: m.exports })
}
