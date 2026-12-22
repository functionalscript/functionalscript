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
 * @import { ConstantOf, FunctionOf, Interface, LoopParamOf, Module, Sealed, SealedDef, Signature, Term, Type, Typed, TypedArm, TypedTerm } from '../types.ts'
 * @import { _Env, _Frame, _Go, _Local, _Mode, _Name, _Reach, _Reached, _Left, _Asked, _Step, _Steps } from './private.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { error, ok, okList } from '../../types/result/module.f.js'
import { at, empty, fromEntries, setReplace } from '../../types/ordered_map/module.f.js'
import { checkPlain } from '../check/module.f.js'
import { definedBy, equal, fieldName, freshName, inside, interfacesOf, isCopy, isLocalName, isOwn, isWithin, leaves, never } from '../module.f.js'
import { quote, show } from '../print/module.f.js'
import { concat } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'

// sets of names, as lists

/** No name. @type {readonly string[]} */
const nothing = []

/** The names of `a` that `b` does not have. @type {(a: readonly string[], b: readonly string[]) => readonly string[]} */
const minus = (a, b) => a.filter(x => !b.includes(x))

/** The names of `a`, then those of `b` that `a` does not have. @type {(a: readonly string[], b: readonly string[]) => readonly string[]} */
const union = (a, b) => [...a, ...minus(b, a)]

/** Whether a name is `x` or one of its fields' `x[k]`, at any depth. */
const within = isWithin

/** Whether two names read the same local: one is the other, or a field of it. @type {(x: string, y: string) => boolean} */
const overlap = (x, y) => within(x)(y) || within(y)(x)

/** The names of `a` that are none of `xs` and no field of one. @type {(a: readonly string[], xs: readonly string[]) => readonly string[]} */
const without = (a, xs) => a.filter(y => !xs.some(x => within(x)(y)))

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

/** The locals that a term reads, a field of a local by its name `p[k]`. @type {(t: Typed) => readonly string[]} */
const free = ([, t]) => {
    /** @type {(ts: readonly Typed[]) => readonly string[]} */
    const all = ts => ts.reduce((r, x) => union(r, free(x)), nothing)
    switch (t[0]) {
        case 'get': { return [t[1]] }
        case 'let': { return union(free(t[2]), without(free(t[3]), [t[1]])) }
        case 'op': { return all(t[2]) }
        case 'call': { return all(t[3]) }
        case 'call_ref': { return all([t[1], ...t[2]]) }
        case 'make': { return all(t[1].map(([, x]) => x)) }
        case 'field': {
            const p = pathOf(t)
            return p === null ? free(t[1]) : [p]
        }
        case 'variant': { return free(t[3]) }
        case 'match': { return t[2].reduce((r, [, binder, body]) => union(r, without(free(body), binder === null ? nothing : [binder])), free(t[1])) }
        case 'block': { return free(t[3]) }
        case 'loop': { return union(all(t[2].map(([, , first]) => first)), without(free(t[3]), t[2].map(([k]) => k))) }
        case 'br': { return free(t[2]) }
        default: { return nothing }
    }
}

/** The names that a term binds: of a `let`, of an arm and of a loop's parameter. @type {(t: Typed) => readonly string[]} */
const bound = ([, t]) => {
    switch (t[0]) {
        case 'let': { return [t[1], ...bound(t[2]), ...bound(t[3])] }
        case 'op': { return t[2].flatMap(x => bound(x)) }
        case 'call': { return t[3].flatMap(x => bound(x)) }
        case 'call_ref': { return [t[1], ...t[2]].flatMap(x => bound(x)) }
        case 'make': { return t[1].flatMap(([, x]) => bound(x)) }
        case 'field': { return bound(t[1]) }
        case 'variant': { return bound(t[3]) }
        case 'match': { return [...bound(t[1]), ...t[2].flatMap(([, binder, body]) => [...(binder === null ? nothing : [binder]), ...bound(body)])] }
        case 'block': { return bound(t[3]) }
        case 'loop': { return [...t[2].flatMap(([k, , first]) => [k, ...bound(first)]), ...bound(t[3])] }
        case 'br': { return bound(t[2]) }
        default: { return nothing }
    }
}

/** Why a function with a local of a name that a field's may be is refused. @type {(fn: string, x: string) => string} */
const notLocal = (fn, x) => `${fn}: a local is named ${x}, and a name with [ is a field's`

// new names

/** The first name `$k`, from `k = n`, that the function does not take, and the number after it. @type {(taken: readonly string[], n: number) => readonly [string, number]} */
const fresh = (taken, n) => freshName(x => !taken.includes(x), k => `$${k}`, n)

/** `count` new names, and the number after the last. @type {(taken: readonly string[], count: number, n: number) => readonly [readonly string[], number]} */
const freshMany = (taken, count, n) => {
    if (count === 0) { return [nothing, n] }
    const [x, n1] = fresh(taken, n)
    const [xs, n2] = freshMany(taken, count - 1, n1)
    return [[x, ...xs], n2]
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
const bind = (env, x, l) => ({ ...env, locals: setReplace(x)(l)(env.locals) })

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

/** The locals that a local leans on: what a product was made from, and nothing for any other local. @type {(env: _Env, x: string) => readonly string[]} */
const leansOn = (env, x) => {
    const l = localAt(env, x)
    return l[0] === 'view' ? l[1] : nothing
}

/** Some fields of locals and some more, each once. @type {(a: readonly _Reach[], b: readonly _Reach[]) => readonly _Reach[]} */
const reaches = (a, b) => [...a, ...b.filter(([root, keys]) => !a.some(([r, ks]) => r === root && ks.length === keys.length && ks.every((k, j) => k === keys[Number(j)])))]

/** All that a term reads, each as a local. @type {(x: Typed) => readonly _Reach[]} */
const readWhole = x => free(x).map(y => /** @type {const} */ ([y, []]))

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

/** What leaves for a label and what more does, each label once. @type {(a: readonly _Left[], b: readonly _Left[]) => readonly _Left[]} */
const leftBoth = (a, b) => b.reduce(
    /** @type {(r: readonly _Left[], left: _Left) => readonly _Left[]} */
    (r, [label, from]) => r.some(([l]) => l === label) ? r.map(left => left[0] === label ? /** @type {const} */ ([label, reaches(left[1], from)]) : left) : [...r, [label, from]],
    a)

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
 * @type {(x: Typed, keys: readonly string[], targets: readonly _Asked[]) => _Reached}
 */
const reached = (x, keys, targets) => {
    const [, t] = x
    /** What a name that the term binds for `value` stands for, in what its body is read from. @type {(name: string, value: Typed, body: readonly _Reach[]) => readonly _Reach[]} */
    const through = (name, value, body) => body.reduce(
        /** @type {(r: readonly _Reach[], reach: _Reach) => readonly _Reach[]} */
        (r, reach) => reaches(r, reach[0] === name ? reached(value, reach[1], targets)[0] : within(name)(reach[0]) ? readWhole(value) : [reach]),
        [])
    /** The same in a value and in all that leaves. @type {(name: string, value: Typed, body: _Reached) => _Reached} */
    const throughAll = (name, value, [from, left]) => [through(name, value, from), left.map(([label, f]) => /** @type {const} */ ([label, through(name, value, f)]))]
    /** What leaves the terms whose values are not the term's own. @type {(xs: readonly Typed[]) => readonly _Left[]} */
    const leftIn = xs => xs.reduce(
        /** @type {(r: readonly _Left[], y: Typed) => readonly _Left[]} */
        (r, y) => leftBoth(r, reached(y, [], targets)[1]),
        [])
    switch (t[0]) {
        case 'get': { return [[[t[1], keys]], []] }
        case 'field': { return reached(t[1], [t[2], ...keys], targets) }
        case 'let': {
            const [from, left] = throughAll(t[1], t[2], reached(t[3], keys, targets))
            return [from, leftBoth(leftIn([t[2]]), left)]
        }
        case 'match': {
            return t[2].reduce(
                /** @type {(r: _Reached, arm: TypedArm) => _Reached} */
                ([from, left], [, binder, body]) => {
                    const arm = reached(body, keys, targets)
                    const [f, l] = binder === null ? arm : throughAll(binder, t[1], arm)
                    return [completes(body) ? reaches(from, f) : from, leftBoth(left, l)]
                },
                [[], leftIn([t[1]])])
        }
        case 'block': {
            const [from, left] = reached(t[3], keys, [[t[1], keys], ...targets])
            return [left.reduce((r, [label, f]) => label === t[1] ? reaches(r, f) : r, from), left.filter(([label]) => label !== t[1])]
        }
        case 'loop': {
            const names = t[2].map(([k]) => k)
            /** A parameter stands for all that the loop reads. @type {(from: readonly _Reach[]) => readonly _Reach[]} */
            const outside = from => from.some(([root]) => names.some(k => root === k || within(k)(root))) ? reaches(from.filter(([root]) => !names.some(k => root === k || within(k)(root))), readWhole(x)) : from
            const [from, left] = reached(t[3], keys, [[t[1], null], ...targets])
            return [outside(from), leftBoth(leftIn(t[2].map(([, , first]) => first)), left.map(([label, f]) => /** @type {const} */ ([label, outside(f)])))]
        }
        case 'br': {
            const target = targets.find(([label]) => label === t[1])
            const at = target === undefined ? null : target[1]
            const [, left] = reached(t[2], [], targets)
            return [[], at === null ? left : leftBoth(left, [[t[1], reached(t[2], at, targets)[0]]])]
        }
        case 'make': {
            // A field of a product that is made there is read from that field's value, and the rest only leave.
            const [key, ...rest] = keys
            const field = t[1].find(([k]) => k === key)
            if (field === undefined) { return [readWhole(x), leftIn(partsIn(t))] }
            const [from, left] = reached(field[1], rest, targets)
            return [from, leftBoth(left, leftIn(t[1].flatMap(([k, y]) => k === key ? [] : [y])))]
        }
        default: { return [readWhole(x), leftIn(partsIn(t))] }
    }
}

/**
 * The locals that a value which a `let` borrows leans on: the fields of
 * locals that it is read from, with those that the products among them
 * lean on.
 *
 * @type {(env: _Env, t: Typed) => readonly string[]}
 */
const readsOf = (env, t) => {
    const names = reached(t, [], [])[0].reduce((r, [root, keys]) => union(r, [keys.reduce(fieldName, root)]), nothing)
    return names.reduce((r, x) => union(r, leansOn(env, x)), names)
}

/**
 * Whether a local is read after a term: itself, a field of it or what it is
 * a field of, or a product that leans on one of those.
 *
 * @type {(env: _Env, x: string, live: readonly string[]) => boolean}
 */
const isLive = (env, x, live) => live.some(y => overlap(x, y) || leansOn(env, y).some(z => overlap(x, z)))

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
const bindingOf = (env, t, e) => counted(env, t) ? ['own', t] : holds(env, t) ? ['view', readsOf(env, e)] : ['plain']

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
    return lent ? [[x, ['view', readsOf(env, e)]]] : t[0] === 'product' && holds(env, t) ? partsOf(env, x, t, x, ['get', x]) : [[x, bindingOf(env, t, e)]]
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
    const [names, n1] = parts.reduce(
        /** @type {(acc: readonly [readonly (string | null)[], number], x: Typed, k: number) => readonly [readonly (string | null)[], number]} */
        ([done, m], x, k) => {
            if (k > last || isSimple(env, inner(x))) { return [[...done, null], m] }
            const [y, m1] = fresh(env.taken, m)
            return [[...done, y], m1]
        },
        [[], n])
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

/** Whether a term may throw: has a call in it that answers `never`. @type {(x: Typed) => boolean} */
const throws = x => ((x[1][0] === 'call' || x[1][0] === 'call_ref') && !completes(x)) || inside(x[1]).some(throws)

/**
 * The last of some parts that may leave the term that they make, by a `br` out of it, or `-1`. Where the term
 * holds its parts in locals before it drops, a `br` or a call that answers `never`, so is the last one that may
 * throw: the parts before it are then in locals, which its throw drops.
 *
 * @type {(parts: readonly Typed[], held: boolean) => number}
 */
const lastLeaving = (parts, held) => parts.findLastIndex(x => leaves(x).length > 0 || (held && throws(x)))

/** The greater of two indices. @type {(a: number, b: number) => number} */
const later = (a, b) => a > b ? a : b

/**
 * A call, its temporaries named: each argument that its parameter borrows,
 * of a sealed type and no value already, and each argument that may leave
 * the call, and every argument before the last of those that does
 * something, bound to a new local around the call.
 *
 * @type {(env: _Env, type: Type, module: string, name: string, args: readonly Typed[], n: number) => readonly [Typed, number]}
 */
const namedCall = (env, type, module, name, args, n) => {
    const { params } = signatureOf(env, module, name)
    const lent = args.map((x, k) => !isOwn(params[Number(k)]) && counted(env, x[0]) && !isSimple(env, x))
    return settle(env, type, args, later(lent.lastIndexOf(true), lastLeaving(args, equal(type, never))), n, xs => ['call', module, name, xs])
}

/** @type {_Name} */
const named = (env, typed, n) => {
    const [type, t] = typed
    /** @type {(ts: readonly Typed[], m: number) => readonly [readonly Typed[], number]} */
    const each = (ts, m) => ts.reduce(
        /** @type {(acc: readonly [readonly Typed[], number], x: Typed) => readonly [readonly Typed[], number]} */
        ([done, k], x) => {
            const [y, k1] = named(env, x, k)
            return [[...done, y], k1]
        },
        [[], m])
    switch (t[0]) {
        case 'let': {
            const [[e, body], n1] = each([t[2], t[3]], n)
            return [[type, ['let', t[1], e, body]], n1]
        }
        case 'op': {
            const [args, n1] = each(t[2], n)
            return [[type, ['op', t[1], args]], n1]
        }
        case 'call': {
            const [args, n1] = each(t[3], n)
            return namedCall(env, type, t[1], t[2], args, n1)
        }
        case 'call_ref': {
            const of = t[1][0]
            assert(of[0] === 'code', of)
            // The callee first, then the arguments, as the checker and the emitter do.
            const [parts, n1] = each([t[1], ...t[2]], n)
            const lent = t[2].map((x, k) => of[1][Number(k)][0] !== 'own' && counted(env, x[0]) && !isSimple(env, x))
            const arg = lent.lastIndexOf(true)
            return settle(env, type, parts, later(arg < 0 ? -1 : arg + 1, lastLeaving(parts, equal(type, never))), n1,
                xs => ['call_ref', xs[0], xs.slice(1)])
        }
        case 'make': {
            // A field that may leave the product, by a `br` or a throw, and each before it that does something, is
            // bound to a new local around it, so that what the fields before it own is in locals, which the exit drops.
            const [xs, n1] = each(t[1].map(([, x]) => x), n)
            return settle(env, type, xs, lastLeaving(xs, true), n1, ys => ['make', t[1].map(([k], j) => [k, ys[Number(j)]])])
        }
        case 'field': {
            const [[e], n1] = each([t[1]], n)
            // A product that is computed there and holds a counted value is bound to a local first, which owns
            // what the product does or borrows it, so that nothing that it holds is dropped before the field is
            // read, and what is left of it is dropped after.
            if (pathOf(e[1]) === null && e[1][0] !== 'get' && holds(env, e[0])) {
                const [y, n2] = fresh(env.taken, n1)
                return [[type, ['let', y, e, [type, ['field', [e[0], ['get', y]], t[2]]]]], n2]
            }
            /** @type {Typed} */
            const read = [type, ['field', e, t[2]]]
            // A product of a counted value that is a field of a value made there is bound to a local, which
            // borrows it, so that a context that takes it over copies it from the local.
            if (type[0] !== 'product' || !holds(env, type) || pathOf(read[1]) !== null) { return [read, n1] }
            const [y, n2] = fresh(env.taken, n1)
            return [[type, ['let', y, read, [type, ['get', y]]]], n2]
        }
        case 'variant': {
            const [[e], n1] = each([t[3]], n)
            return [[type, ['variant', t[1], t[2], e]], n1]
        }
        case 'match': {
            const [[e, ...bodies], n1] = each([t[1], ...t[2].map(([, , body]) => body)], n)
            /** @type {readonly TypedArm[]} */
            const arms = t[2].map(([variants, binder, , written], k) => [variants, binder, bodies[Number(k)], written])
            if (!counted(env, e[0]) || isSimple(env, e)) { return [[type, ['match', e, arms]], n1] }
            const [y, n2] = fresh(env.taken, n1)
            return [[type, ['let', y, e, [type, ['match', [e[0], ['get', y]], arms]]]], n2]
        }
        case 'block': {
            const [[body], n1] = each([t[3]], n)
            return [[type, ['block', t[1], t[2], body]], n1]
        }
        case 'loop': {
            const [firsts, n1] = each(t[2].map(([, , first]) => first), n)
            const [[body], n2] = each([t[3]], n1)
            return settle(env, type, firsts, lastLeaving(firsts, false), n2, xs => ['loop', t[1], t[2].map(([k, x], j) => [k, x, xs[Number(j)]]), body])
        }
        case 'br': {
            const [of, v] = t[2]
            if (v[0] !== 'make') {
                const [[e], n1] = each([t[2]], n)
                return [[type, ['br', t[1], e]], n1]
            }
            // The fields of a product that a `br` gives are bound around the `br`, not around the product.
            const [fields, n1] = each(v[1].map(([, x]) => x), n)
            return settle(env, type, fields, lastLeaving(fields, true), n1, xs => ['br', t[1], [of, ['make', v[1].map(([k], j) => [k, xs[Number(j)]])]]])
        }
        default: { return [typed, n] }
    }
}

// the second pass: ownership

/**
 * Terms that give values, written in their order, each as its mode says,
 * from the owned locals that the one before leaves, while what the ones
 * after it read, and `live`, is read later.
 *
 * @type {(go: _Go, env: _Env, items: readonly (readonly [Typed, _Mode])[], owned: readonly string[], live: readonly string[], n: number) => Result<_Steps, string>}
 */
const sequence = (go, env, items, owned, live, n) => {
    /** @type {(acc: Result<_Steps, string>, item: readonly [Typed, _Mode], k: number) => Result<_Steps, string>} */
    const step = (acc, [x, mode], k) => {
        if (acc[0] === 'error') { return acc }
        const { terms, owned: o, n: m } = acc[1]
        const later = items.slice(k + 1).reduce((r, [y]) => union(r, free(y)), live)
        const r = go(env, x, mode, o, later, m)
        return r[0] === 'error' ? r : ok({ terms: [...terms, r[1].term], owned: r[1].owned, n: r[1].n })
    }
    return items.reduce(step, ok({ terms: [], owned, n }))
}

/**
 * A `get`, or a field of a product local, `term` the read of the local `x`:
 * a local of no sealed type, or one that its context borrows, as it is; an
 * owned local at its last use, where its context takes it over, moved; and
 * anywhere else that its context takes it over, a copy. A product local
 * that its context takes over moves whole at its last use, where it still
 * owns every field, and is a product of its fields, each so taken, otherwise.
 *
 * @type {(env: _Env, type: Type, x: string, term: Term, mode: _Mode, owned: readonly string[], live: readonly string[], n: number) => Result<_Step, string>}
 */
const getStep = (env, type, x, term, mode, owned, live, n) => {
    const local = localOf(env, x)
    if (local[0] === 'parts' && mode === 'take' && type[0] === 'product') {
        // At its last use with every field still owned, the product moves whole, in one walk of the owned locals.
        if (!isLive(env, x, live)) {
            const rest = owned.filter(y => !within(x)(y))
            if (owned.length - rest.length === countOf(env, type)) { return ok({ term, owned: rest, n }) }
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
    if (owned.includes(x) && !isLive(env, x, live)) { return ok({ term, owned: minus(owned, [x]), n }) }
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
 * @type {(go: _Go, env: _Env, x: string, e: Typed, body: Typed, mode: _Mode, owned: readonly string[], live: readonly string[], n: number) => Result<_Step, string>}
 */
const letStep = (go, env, x, e, body, mode, owned, live, n) => {
    // A product that only reads what a local or a field holds is borrowed, as a counted value that is lent is.
    const lent = isLentTo(env, e)
    const v = go(env, e, lent ? 'read' : 'take', owned, union(live, without(free(body), [x])), n)
    if (v[0] === 'error') { return v }
    const { term: init, owned: o1, n: n1 } = v[1]
    const locals = localsOf(env, x, e, lent)
    const inner = bindAll(env, locals)
    const mine = locals.flatMap(([k, l]) => l[0] === 'own' ? [k] : [])
    const b = go(inner, body, mode, [...o1, ...mine], live, n1)
    if (b[0] === 'error') { return b }
    const { term: rest, owned: o2, n: n2 } = b[1]
    const left = mine.filter(k => o2.includes(k))
    if (!completes(body) || left.length === 0) { return ok({ term: ['let', x, init, rest], owned: o2, n: n2 }) }
    const d = after(inner, rest, left, n2)
    return d[0] === 'error' ? d : ok({ term: ['let', x, init, d[1][0]], owned: minus(o2, left), n: d[1][1] })
}

/**
 * A `match`: its operand lent to each arm that names it, whose name borrows
 * it, so that such an arm moves no local that the operand reads; then each
 * arm, from what the operand leaves, and each arm that completes drops what
 * another consumed. An arm that names no operand borrows nothing of it, so
 * it may move what the operand read, as the arms of an `if` do.
 *
 * @type {(go: _Go, env: _Env, mode: _Mode, operand: Typed, arms: readonly TypedArm[], owned: readonly string[], live: readonly string[], n: number) => Result<_Step, string>}
 */
const matchStep = (go, env, mode, operand, arms, owned, live, n) => {
    const later = arms.reduce((r, [, binder, body]) => union(r, without(free(body), binder === null ? nothing : [binder])), live)
    const o = go(env, operand, 'read', owned, later, n)
    if (o[0] === 'error') { return o }
    const { term: e, owned: from, n: n1 } = o[1]
    const inside = union(live, free(operand))
    /** @type {(acc: Result<readonly [readonly (readonly [TypedArm, _Step])[], number], string>, arm: TypedArm) => Result<readonly [readonly (readonly [TypedArm, _Step])[], number], string>} */
    const walk = (acc, arm) => {
        if (acc[0] === 'error') { return acc }
        const [done, m] = acc[1]
        const [, binder, body] = arm
        const r = binder === null ? go(env, body, mode, from, live, m) : go(bind(env, binder, ['borrow']), body, mode, from, inside, m)
        return r[0] === 'error' ? r : ok([[...done, [arm, r[1]]], r[1].n])
    }
    const walked = arms.reduce(walk, ok([[], n1]))
    if (walked[0] === 'error') { return walked }
    const [steps, n2] = walked[1]
    const open = steps.flatMap(([[, , body], s]) => completes(body) ? [s.owned] : [])
    const left = from.filter(x => open.every(os => os.includes(x)))
    /** @type {(acc: Result<readonly [readonly (readonly [readonly string[] | null, string | null, Term])[], number], string>, step: readonly [TypedArm, _Step]) => Result<readonly [readonly (readonly [readonly string[] | null, string | null, Term])[], number], string>} */
    const finish = (acc, [[, binder, body, written], s]) => {
        if (acc[0] === 'error') { return acc }
        const [done, m] = acc[1]
        const d = completes(body) ? after(env, s.term, minus(s.owned, left), m) : ok([s.term, m])
        return d[0] === 'error' ? d : ok([[...done, [written, binder, d[1][0]]], d[1][1]])
    }
    const finished = steps.reduce(finish, ok([[], n2]))
    if (finished[0] === 'error') { return finished }
    const [written, n3] = finished[1]
    return ok({ term: ['match', e, written], owned: left, n: n3 })
}

/**
 * A `loop`: the first values, taken over, so that each parameter of a
 * sealed type owns its value; then the body, a region of its own, which the
 * locals around it are lent to, after whose value what is left of the
 * parameters is dropped.
 *
 * @type {(go: _Go, env: _Env, mode: _Mode, label: string, params: readonly (readonly [string, Type, Typed])[], body: Typed, owned: readonly string[], live: readonly string[], n: number) => Result<_Step, string>}
 */
const loopStep = (go, env, mode, label, params, body, owned, live, n) => {
    /** @type {readonly (readonly [Typed, _Mode])[]} */
    const items = params.map(([, , first]) => [first, 'take'])
    const r = sequence(go, env, items, owned, union(live, without(free(body), params.map(([k]) => k))), n)
    if (r[0] === 'error') { return r }
    const { terms, owned: o, n: n1 } = r[1]
    /** @type {_Frame} */
    const frame = [label, o, ['loop', params.map(([, x]) => modeOf(env, x))]]
    const inner = { ...params.reduce((x, [k, t, first]) => bind(x, k, bindingOf(env, t, first)), env), frames: [...env.frames, frame] }
    const b = go(inner, body, mode, params.flatMap(([k, x]) => counted(env, x) ? [k] : []), live, n1)
    if (b[0] === 'error') { return b }
    const { term: rest, owned: o2, n: n2 } = b[1]
    const d = completes(body) ? after(inner, rest, o2, n2) : ok([rest, n2])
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
    const [names, n1] = terms.reduce(
        /** @type {(acc: readonly [readonly (string | null)[], number], x: Term) => readonly [readonly (string | null)[], number]} */
        ([done, m], x) => {
            if (isValue(inner(x))) { return [[...done, null], m] }
            const [y, m1] = fresh(env.taken, m)
            return [[...done, y], m1]
        },
        [[], n])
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
 * @type {(go: _Go, env: _Env, label: string, value: Typed, owned: readonly string[], n: number) => Result<_Step, string>}
 */
const brStep = (go, env, label, value, owned, n) => {
    const k = env.frames.findLastIndex(([l]) => l === label)
    const [, , target] = env.frames[Number(k)]
    const next = target[0] === 'loop' ? repeatOf(value) : []
    /** @type {readonly (readonly [Typed, _Mode])[]} */
    const items = target[0] === 'loop' ? next.map(([, x], j) => [x, target[1][Number(j)]]) : [[value, target[1]]]
    const r = sequence(go, env, items, owned, nothing, n)
    if (r[0] === 'error') { return r }
    const { terms, owned: o, n: n1 } = r[1]
    /** @type {(xs: readonly Term[]) => Term} */
    const transfer = xs => ['br', label, target[0] === 'loop' ? ['make', next.map(([f], j) => [f, xs[Number(j)]])] : xs[0]]
    const leaving = env.frames.slice(k + 1).reduce((x, [, outer]) => union(x, outer), o)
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
 * @type {(env: _Env, all: readonly string[], lent: readonly string[]) => readonly string[]}
 */
const unlent = (env, all, lent) => {
    const borrowed = lent.reduce((r, x) => union(r, leansOn(env, x)), lent)
    return all.filter(x => !borrowed.some(y => within(y)(x)))
}

/**
 * A call that answers `never`, as a throw does: it never returns, so what
 * the function owns would be abandoned. Its arguments, then the drops of
 * what the function owns but what the call borrows, each argument held by
 * a new local meanwhile, then the call, so that a throw leaves nothing
 * behind but the value that it takes over
 * ([slice 7's choice 4](../todo/slices.md#decisions-for-slice-7-2026-11-15)).
 *
 * @type {(env: _Env, module: string, name: string, args: readonly Term[], lent: readonly string[], owned: readonly string[], n: number) => Result<_Step, string>}
 */
const failStep = (env, module, name, args, lent, owned, n) => {
    const all = env.frames.reduce((x, [, outer]) => union(x, outer), owned)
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
            const lent = args.reduce((r, x, k) => takes(x, k) ? r : union(r, free(x)), nothing)
            const r = sequence(go, env, items, owned, union(live, lent), n)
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
            const lent = t[2].reduce((r, x, k) => params[Number(k)][0] === 'own' ? r : union(r, free(x)), nothing)
            const r = sequence(go, env, items, owned, union(live, lent), n)
            if (r[0] === 'error') { return r }
            const { terms, owned: o, n: n1 } = r[1]
            const c = terms[0]
            const args = terms.slice(1)
            // A call_ref that answers never drops what the function owns, as a failing call does.
            if (!completes(typed)) {
                const all = env.frames.reduce((x, [, outer]) => union(x, outer), o)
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
            /** @type {_Frame} */
            const frame = [label, owned, ['block', mode]]
            const r = go({ ...env, frames: [...env.frames, frame] }, body, mode, nothing, live, n)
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
    const env = { fn, functions, imports, own, guarded, taken: [...params.map(([k]) => k), ...bound(body)], locals: fromEntries(locals), frames: [['return', nothing, ['return', mode]]] }
    const odd = env.taken.find(x => !isLocalName(x))
    if (odd !== undefined) { return error(notLocal(fn, odd)) }
    const [plain, n] = named(env, body, 0)
    const r = go(env, plain, mode, locals.flatMap(([k, l]) => l[0] === 'own' ? [k] : []), nothing, n)
    if (r[0] === 'error') { return r }
    const { term, owned, n: n1 } = r[1]
    const d = completes(plain) ? after(env, term, owned, n1) : ok([term, n1])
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
    const env = { fn, functions, imports, own, guarded: late, taken: bound(value), locals: empty, frames: [] }
    const odd = env.taken.find(x => !isLocalName(x))
    if (odd !== undefined) { return error(notLocal(fn, odd)) }
    const [plain, n] = named(env, value, 0)
    const r = go(env, plain, 'take', nothing, nothing, n)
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
