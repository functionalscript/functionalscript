/**
 * The records pass: a module's plain stage again, where an object that a
 * function builds and only reads back, by keys that it has, is a local for
 * each of its values instead of an object
 * ([benchmark.md, lever 3](../../../doc/sasha-gil/ir/benchmark.md#levers)).
 * The lowering builds an object literal of values of `any` with
 * Containers, since it may leave its function, and reads one with L1's
 * `get`. Where it never leaves, the pass splits it, so nothing builds it
 * and nothing looks a key up.
 *
 * - **What the pass splits.** An object that a function builds is a
 *   `match` of Containers' `seal` of a `push_property` of each of its keys,
 *   string literals, onto `begin_object` of their count, whose arm for an
 *   object names it and whose other arm traps, as the lowering writes one;
 *   or, as every module lowered over a runtime does, Arrays' `object_seal` of an
 *   `object_push` of each key onto `object_begin` of their count, which
 *   needs no `match`, since it answers an object.
 *   It is split where every value that it may become is read only by L1's
 *   `get` of a key that it has, through the locals that hold it: a `let`,
 *   whose value is the object at the end of a chain of `let`s, and a loop's
 *   parameter, whose first and next values are such chains. The keys of
 *   every object that a local may hold are the same, in the same order.
 * - **What keeps an object.** A `br` to a loop whose value is not a
 *   product of the loop's parameters keeps each of them. Any other use of a value that it may become:
 *   an argument of any other call, a value that the function answers, that
 *   a `block` answers, that a product, a variant or another object holds,
 *   the operand of a `match`, a read of a key that it has not, or a read
 *   of a value that may be something else. Then every object that the
 *   value may come from stays one, and so does every local that it passes
 *   through. A local that a parameter or an arm binds is never split.
 *   A value that a read answers is widened to `any` with a `block` whose
 *   label is fresh in the function (`W`, or `W_` when `W` or a `br W` is
 *   open), unless it is already a `block` of full `any`. Locals and object
 *   sites are widened too: a parameter of `any.only(string)`, or a nested
 *   object of kind `object`, must not stand in for `get`, which answers
 *   `any`. A later round still finds a site under a widen `block` this
 *   pass introduced and may split it; ownership is the labels `settled`
 *   recorded from each round, not the `W`/`W_` spelling — a user-authored
 *   `block W` is never peeled, so a `br` to its label stays inside. Each
 *   wrap picks a label fresh in the function and in the term it wraps, so
 *   a nested widen (outer `if` around an inner split read) does not reopen
 *   `W` inside `W`. A plain local of full `any` (a parameter of `any`)
 *   is left as it is: it already answers what `get` would.
 * - **How it splits.** A local `s` of keys `i` and `acc` is the locals
 *   `s.i` and `s.acc`, of `any`: a `let` binds each, a loop has a
 *   parameter for each, and a `br` gives each. The `let`s of the chain that
 *   makes its value are written before, renamed `s/#1`, so that no name
 *   that the rest reads is shadowed. A key or a name in a new name has
 *   `\`, `.` and `/` escaped by a `\`, so `s.p.q` is the key `q` of
 *   `s.p` and `s.p\.q` the key `p.q` of `s`, and no new name is another. A
 *   new split name that is already a binder of the function, or that this
 *   rewrite would write twice, keeps every object of that function: cast
 *   arms like `p0.array` share the `.` spelling, escaped keys can make two
 *   origins spell the same (`r` + `x.y` and `r.x\` + `y` both write
 *   `r.x\.y`), and a loop whose initial and `br` chains both write `let t`
 *   under `s` would bind `s/t` (or `s.x` as both a `let` and a parameter)
 *   twice in nested scopes. Binders that only use those characters for kind
 *   casts do not block an unrelated split.
 *   A read `get(s, 'i')` is `s.i`, and a `let` of such a read is no
 *   local of its own but `s.i` itself, so nothing copies it. A read of a
 *   term whose value may be such an object reads the key at each end of
 *   the term instead: an object's value, or a split local's.
 * - **Nothing moves past what does something.** A chain moves before a
 *   loop or a `br` only where all but one of its values do nothing, as a
 *   local, a literal or an object of these does nothing, and a read of
 *   one key skips the other values of an object only where each of them
 *   does nothing; otherwise the object stays.
 *
 * The plain stage has no `dup` and no `drop`, so the lifetime pass that
 * runs after it owns each split local as it owns any other.
 *
 * @module
 *
 * @import { List } from '../../types/list/types.ts'
 * @import { Entry, OrderedMap } from '../../types/ordered_map/types.ts'
 * @import { StringSet } from '../../types/string_set/types.ts'
 * @import { Split } from '../split/types.ts'
 * @import { Fn, Match, Module, Term, Type } from '../types.ts'
 * @import { _Env, _Fact, _Label, _Local, _Reads, _Site, _Source, _Split } from './private.ts'
 */

import { assertNotNullish } from '../../asserts/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { concat, map, reverse } from '../../types/list/module.f.js'
import { at, entries, fromEntries, setReplace } from '../../types/ordered_map/module.f.js'
import { contains, empty as noNames, fromValues as stringSet, set as add, values as names } from '../../types/string_set/module.f.js'
import { binders, collect, freshName, someTerm } from '../module.f.js'
import { done, settleSplit, splitMap } from '../split/module.f.js'

/** @type {_Env} */
const top = { locals: [], labels: [] }

/** The local that a name reads where `env` stands. @type {(env: _Env, name: string) => _Local | undefined} */
const localOf = (env, name) => env.locals.find(([k]) => k === name)

/** A scope with one more local. @type {(env: _Env, local: _Local) => _Env} */
const bind = (env, local) => ({ ...env, locals: [local, ...env.locals] })

/** A scope with one more label. @type {(env: _Env, label: _Label) => _Env} */
const label_ = (env, label) => ({ ...env, labels: [label, ...env.labels] })

/** Whether a term does nothing: a local or a literal. @type {(t: Term) => boolean} */
const isPure = t => t[0] === 'get' || t[0] === 'lit'

/** Whether a type is full `any` (not a subset). @type {(ty: Type) => boolean} */
const isFullAny = ty => ty[0] === 'sealed' && ty[3] === null

/**
 * A widen `block` this pass introduced: full `any`, and its label is one
 * `settled` recorded from a prior round. Label text alone is not ownership
 * — a user may author `block W`.
 *
 * @type {(widens: readonly string[], t: Term) => boolean}
 */
const isWidenBlock = (widens, t) => t[0] === 'block' && isFullAny(t[2]) && widens.includes(t[1])

/**
 * A pass-introduced widen `block`'s body, or the term itself. Does not peel
 * a user-authored block (a `br` to its label would escape).
 *
 * @type {(widens: readonly string[], t: Term) => Term}
 */
const peelWiden = (widens, t) => isWidenBlock(widens, t)
    ? peelWiden(widens, /** @type {readonly ['block', string, Type, Term]} */ (t)[3])
    : t

/**
 * The two ways the lowering builds an object: NaNVM's, through
 * Containers' `begin_object`, `push_property` and `seal`, narrowed by a
 * `match`; and the IR heap's, the lowering's, through Arrays'
 * `object_begin`, `object_push` and `object_seal`, whose result is an
 * object already.
 *
 * @typedef {{ readonly module: string, readonly begin: string, readonly put: string }} _Form
 */

/** @type {_Form} */
const nanvmForm = { module: 'Containers', begin: 'begin_object', put: 'push_property' }

/** @type {_Form} */
const irForm = { module: 'Arrays', begin: 'object_begin', put: 'object_push' }

/**
 * The form of an object that a term builds as the lowering writes one, and
 * the chain of pushes that its seal takes, or `null`.
 *
 * @type {(t: Term) => readonly [_Form, Term] | null}
 */
const chainOf = t => {
    if (t[0] === 'call') {
        return t[1] === 'Arrays' && t[2] === 'object_seal' && t[3].length === 1 ? [irForm, t[3][0]] : null
    }
    if (t[0] !== 'match' || t[2].length !== 2) { return null }
    const [[variants, binder, body], [rest, , other]] = t[2]
    const sealed = t[1]
    return variants === null || variants.length !== 1 || variants[0] !== 'object' || binder === null
        || body[0] !== 'get' || body[1] !== binder || rest !== null || other[0] !== 'trap'
        || sealed[0] !== 'call' || sealed[1] !== 'Containers' || sealed[2] !== 'seal' || sealed[3].length !== 1 ? null
        : [nanvmForm, sealed[3][0]]
}

/**
 * The keys and the values of an object that a term builds as the lowering
 * writes one, or `null`. A pass-introduced widen `block` around a site does
 * not hide it: a later round may still split that site.
 *
 * @type {(widens: readonly string[], t: Term) => _Site | null}
 */
const siteOf = (widens, t) => {
    const chain = chainOf(peelWiden(widens, t))
    if (chain === null) { return null }
    const [form, built] = chain
    /** @type {(b: Term, done: _Site) => _Site | null} */
    const pushed = (b, done) => {
        if (b[0] !== 'call' || b[1] !== form.module) { return null }
        if (b[2] === form.begin) {
            const [count] = b[3]
            return b[3].length === 1 && count[0] === 'lit' && count[2] === BigInt(done.length) ? done : null
        }
        if (b[2] !== form.put || b[3].length !== 3) { return null }
        const [inner, key, value] = b[3]
        return key[0] !== 'lit' || typeof key[2] !== 'string' || done.some(([k]) => k === key[2]) ? null
            : pushed(inner, [[key[2], value], ...done])
    }
    return pushed(built, [])
}

/**
 * The labels a term opens or targets: `block` / `loop` declarations, and
 * `br` destinations (so a widen `block` does not capture an unresolved
 * `br W`).
 *
 * @type {(t: Term) => readonly string[]}
 */
const labelsOf = collect(t => t[0] === 'block' || t[0] === 'loop' || t[0] === 'br' ? [t[1]] : [])

/**
 * A label for a widen `block` that is not already open in the function, not
 * a `br` target in it, and not `return` (always in scope). Prefers `W`,
 * then `W_`, `W__`, …
 *
 * @type {(taken: readonly string[]) => string}
 */
const freshWiden = taken => freshName(x => !taken.includes(x), k => `W${'_'.repeat(k)}`, 0)[0]

/**
 * A value as `get` would answer it: full `any`. A `block` of full `any` is
 * left as it is. Every other term — a local (a parameter may be
 * `any.only(string)`), an object site (kind `object`), a string literal, an
 * `if` of strings — is wrapped in a `block` of `any`, so a subset does not
 * stand in for a `get` and break a later `match` that names another kind.
 * `siteOf` still sees a site under that `block`, so a later round can split
 * it. `taken` is labels already open in the function (`return` included);
 * the wrap also avoids labels that already appear in `t`, so nesting two
 * widens in one rewrite cannot reopen the same name. A `get` of a name in
 * `fullAny` (parameters of full `any`) is not wrapped. `settled` records
 * every new label so later rounds peel only that ownership.
 *
 * `dynamic` is that type, the one that `get` answers.
 *
 * @type {(dynamic: Type, taken: readonly string[], fullAny: readonly string[]) => (t: Term) => Term}
 */
const asGet = (dynamic, taken, fullAny) => t => {
    if (t[0] === 'block' && isFullAny(t[2])) { return t }
    if (t[0] === 'get' && fullAny.includes(t[1])) { return t }
    return /** @type {Term} */ (['block', freshWiden([...taken, ...labelsOf(t)]), dynamic, t])
}

/**
 * Whether the values of a loop's parameters, or of a `br` to it, may be
 * split, whose chains then move before the others: all but one of them do
 * nothing, as a local, a literal, or an object of these does nothing.
 *
 * @type {(widens: readonly string[]) => (values: readonly Term[]) => boolean}
 */
const movable = widens => values => values.filter(x => {
    const site = siteOf(widens, x)
    return !isPure(x) && (site === null || !site.every(([, v]) => isPure(v)))
}).length < 2

/** A key or a name as a part of a new name: `\\`, `.` and `/` escaped. @type {(k: string) => string} */
const escape = k => k.replaceAll('\\', '\\\\').replaceAll('.', '\\.').replaceAll('/', '\\/')

/** The names of the locals that a term binds. @type {(t: Term) => readonly string[]} */
const bound = collect(binders)

/** The keys of an object. @type {(site: _Site) => readonly string[]} */
const keysOf = site => site.map(([k]) => k)

/**
 * The read of a key by `get`, a call of the module's own L1 `get` of a
 * term and a string literal: the term and the key, or `null`.
 *
 * @type {(get: string, t: Term) => readonly [Term, string] | null}
 */
const readOf = (get, t) => {
    if (t[0] !== 'call' || t[1] !== 'self' || t[2] !== get || t[3].length !== 2) { return null }
    const [receiver, key] = t[3]
    return key[0] === 'lit' && typeof key[2] === 'string' ? [receiver, key[2]] : null
}

// the facts

/** Lists one after the other, none of them copied. @type {(ls: readonly List<_Fact>[]) => List<_Fact>} */
const joined = ls => ls.reduceRight((/** @type {List<_Fact>} */ tail, l) => concat(l)(tail), null)

/**
 * The facts of a function and where its value may come from: `facts(get)`
 * of a term at `path`, where `ends` says whether the values of the arms
 * of a `match` are where the term's value comes from, as for a read, or
 * whether the term only passes on the value at the end of a chain of
 * `let`s, as a local's value does. The facts are a list of the lists of
 * the parts, so a term copies none that a part of it has.
 *
 * @type {(get: string, widens: readonly string[]) => (t: Term, path: string, env: _Env, ends: boolean) => readonly [readonly _Source[], List<_Fact>]}
 */
const facts = (get, widens) => {
    /** @type {readonly _Source[]} */
    const opaque = [['opaque']]
    /** @type {(t: Term, path: string, env: _Env, ends: boolean) => readonly [readonly _Source[], List<_Fact>]} */
    const of = (t, path, env, ends) => {
        /**
         * The facts of a term whose value is used where `use` says: each
         * source of it escapes, or flows into a local.
         *
         * @type {(t: Term, path: string, env: _Env, use: string | null) => List<_Fact>}
         */
        const used = (t, path, env, use) => {
            const [from, fs] = of(t, path, env, use === null)
            return concat(fs)(from.map(s => /** @type {_Fact} */ (use === null ? ['escape', s] : ['def', use, s])))
        }
        /** The facts of terms whose values escape, at `path` and their index. @type {(ts: readonly Term[], path: string, env: _Env) => List<_Fact>} */
        const all = (ts, path, env) => joined(ts.map((x, j) => used(x, `${path}/${j}`, env, null)))
        const site = siteOf(widens, t)
        if (site !== null) {
            /** @type {_Fact} */
            const fact = ['site', path, keysOf(site), site.every(([, x]) => isPure(x))]
            return [[['site', path, keysOf(site)]], joined([[fact], ...site.map(([, x], j) => used(x, `${path}/s${j}`, env, null))])]
        }
        const read = readOf(get, t)
        if (read !== null) {
            const [from, fs] = of(read[0], `${path}/0`, env, true)
            return [opaque, concat(fs)([['read', path, read[1], from]])]
        }
        switch (t[0]) {
            case 'get': {
                const local = localOf(env, t[1])
                return [local === undefined ? opaque : [['bind', local[1]]], []]
            }
            case 'let': {
                const value = used(t[2], `${path}/v`, env, path)
                const [from, fs] = of(t[3], `${path}/b`, bind(env, [t[1], path, t[1]]), ends)
                return [from, joined([[['local', path, 'split']], value, fs])]
            }
            case 'match': {
                const operand = used(t[1], `${path}/e`, env, null)
                if (!ends) { return [opaque, joined([operand, ...t[2].map(([, binder, x], j) => used(x, `${path}/a${j}`, binder === null ? env : bind(env, [binder, `${path}/a${j}x`, binder]), null))])] }
                const arms = t[2].map(([, binder, x], j) => {
                    const id = `${path}/a${j}x`
                    const inner = binder === null ? env : bind(env, [binder, id, binder])
                    const [from, fs] = of(x, `${path}/a${j}`, inner, true)
                    return /** @type {const} */ ([from, binder === null ? fs : concat([/** @type {_Fact} */ (['local', id, 'other'])])(fs)])
                })
                return [arms.flatMap(([from]) => from), joined([operand, ...arms.map(([, fs]) => fs)])]
            }
            case 'loop': {
                const params = t[2].map(([k], j) => /** @type {_Local} */ ([k, `${path}#${j}`, k]))
                const moved = !movable(widens)(t[2].map(([, , x]) => x))
                const firsts = t[2].map(([, , x], j) => used(x, `${path}/f${j}`, env, params[Number(j)][1]))
                const inner = label_(params.reduce(bind, env), [t[1], params])
                const [from, fs] = of(t[3], `${path}/b`, inner, ends)
                /** @type {readonly _Fact[]} */
                const own = params.flatMap(([, id]) => [/** @type {_Fact} */ (['local', id, 'split']), ...(moved ? [/** @type {_Fact} */ (['bad', id])] : [])])
                return [ends ? from : opaque, joined([own, ...firsts, fs, ends ? null : from.map(s => /** @type {_Fact} */ (['escape', s]))])]
            }
            case 'br': {
                const target = env.labels.find(([k]) => k === t[1])
                const params = target === undefined ? null : target[1]
                const e = t[2]
                if (params === null) { return [[], used(e, `${path}/v`, env, null)] }
                // a loop's next state that is not a product of its parameters: none of them splits
                if (e[0] !== 'make') { return [[], concat(params.map(([, id]) => /** @type {_Fact} */ (['bad', id])))(used(e, `${path}/v`, env, null))] }
                const moved = !movable(widens)(e[1].map(([, x]) => x))
                /** @type {readonly _Fact[]} */
                const bad = moved ? params.map(([, id]) => /** @type {_Fact} */ (['bad', id])) : []
                return [[], joined([bad, ...e[1].map(([k, x], j) => {
                    const p = params.find(([name]) => name === k)
                    return used(x, `${path}/v${j}`, env, p === undefined ? null : p[1])
                })])]
            }
            case 'block': {
                // A pass-owned widen must not hide a later read's sources: after
                // round one wraps `get(#0)` as `block W: #0`, round two's
                // `get(..., "q")` still has to see the bind (and the site in
                // `#0`'s initializer). A user-authored block stays opaque.
                if (isWidenBlock(widens, t)) {
                    return of(t[3], `${path}/b`, label_(env, [t[1], null]), ends)
                }
                return [opaque, used(t[3], `${path}/b`, label_(env, [t[1], null]), null)]
            }
            case 'op': { return [opaque, all(t[2], path, env)] }
            case 'call': { return [opaque, all(t[3], path, env)] }
            case 'call_ref': { return [opaque, all([t[1], ...t[2]], path, env)] }
            case 'make': { return [opaque, all(t[1].map(([, x]) => x), path, env)] }
            case 'field': { return [opaque, all([t[1]], path, env)] }
            case 'variant': { return [opaque, all([t[3]], path, env)] }
            case 'trap': { return [[], []] }
            default: { return [opaque, []] }
        }
    }
    return of
}

// what to split

/** A source as one text, the same for the same source. @type {(s: _Source) => string} */
const sourceText = s => s[0] === 'opaque' ? s[0] : `${s[0]}:${s[1]}`

/**
 * Whether a fact has an object where it may be split: as what a local takes,
 * or as what a read reads. The keys of every local that `solve` splits, and
 * of every read, are those of such an object, so where no fact has one there
 * is nothing to solve.
 *
 * @type {(f: _Fact) => boolean}
 */
const offered = f => f[0] === 'def' ? f[2][0] === 'site' : f[0] === 'read' && f[3].some(s => s[0] === 'site')

/** Whether a term's value may be an object that it builds: at the end of a chain of `let`s, of an arm, of a loop or of a `block`. @type {(t: Term) => boolean} */
const mayEnd = t => chainOf(t) !== null
    || (t[0] === 'let' || t[0] === 'loop' || t[0] === 'block' ? mayEnd(t[3]) : t[0] === 'match' && t[2].some(([, , x]) => mayEnd(x)))

/**
 * Whether a function's body may have a fact that is {@link offered}: a
 * local that takes an object, or a read of one, where it is built. The
 * terms alone tell, so a function with neither, as most that build objects
 * are, is left before its facts are gathered.
 *
 * @type {(get: string) => (body: Term) => boolean}
 */
const mayOffer = get => someTerm(t => {
    switch (t[0]) {
        case 'let': { return mayEnd(t[2]) }
        case 'loop': { return t[2].some(([, , x]) => mayEnd(x)) }
        case 'br': { return t[2][0] === 'make' && t[2][1].some(([, x]) => mayEnd(x)) }
        default: {
            const read = readOf(get, t)
            return read !== null && mayEnd(read[0])
        }
    }
})

/** The keys of a list, as one text, to compare. @type {(keys: readonly string[]) => string} */
const keyText = keys => keys.map(k => `${k.length}:${k}`).join('')

/** The values that a local takes, in order, from the last one first. @type {(e: Entry<List<_Source>>) => Entry<readonly _Source[]>} */
const inOrder = ([target, taken]) => [target, toArray(reverse(taken))]

/**
 * The locals that an object may reach: those that take one, and those that
 * take the value of such a local. No other local has keys. Each local is
 * followed once, to the locals that take its value.
 *
 * @type {(defs: readonly (readonly [string, string, _Source])[]) => StringSet}
 */
const reachedBy = defs => {
    /** The locals that take the value of each local. */
    const takers = defs.reduce((/** @type {OrderedMap<List<string>>} */ m, [, target, s]) => s[0] === 'bind'
        ? setReplace(s[1])(/** @type {List<string>} */ ({ first: target, tail: at(s[1])(m) }))(m)
        : m, null)
    /** @type {StringSet} */
    let reached = noNames
    /** @type {readonly string[]} */
    let front = defs.flatMap(([, target, s]) => s[0] === 'site' ? [target] : [])
    while (front.length > 0) {
        /** @type {StringSet} */
        const known = reached
        /** @type {readonly string[]} */
        const found = toArray(names(stringSet(front.filter(id => !contains(id)(known)))))
        reached = found.reduce((/** @type {StringSet} */ m, id) => add(id)(m), known)
        front = found.flatMap(id => toArray(at(id)(takers)))
    }
    return reached
}

/**
 * What to split, from a function's facts: the locals and the objects that
 * no fact keeps, removed one round at a time until none is.
 *
 * @type {(fs: readonly _Fact[]) => _Split}
 */
const solve = fs => {
    /** @type {readonly (readonly [string, readonly string[], boolean])[]} */
    const allSites = fs.flatMap(f => f[0] === 'site' ? [/** @type {const} */ ([f[1], f[2], f[3]])] : [])
    /** @type {readonly (readonly [string, string, _Source])[]} */
    const allDefs = fs.flatMap(f => f[0] === 'def' && f[2][0] !== 'opaque' ? [/** @type {const} */ (['def', f[1], f[2]])] : [])
    const reached = reachedBy(allDefs)
    /** Whether an object may come from a source: a fact of any other source tells nothing of what to split. @type {(s: _Source) => boolean} */
    const carries = s => s[0] === 'site' || (s[0] === 'bind' && contains(s[1])(reached))
    const defs = allDefs.filter(([, , from]) => carries(from))
    /** @type {readonly (readonly [string, string, readonly _Source[]])[]} */
    const reads = fs.flatMap(f => f[0] === 'read' && f[3].some(carries) ? [/** @type {const} */ ([f[1], f[2], f[3]])] : [])
    const escaped = stringSet(fs.flatMap(f => f[0] === 'escape' && carries(f[1]) ? [sourceText(f[1])] : []))
    const bad = stringSet(fs.flatMap(f => f[0] === 'bad' ? [f[1]] : []))
    const splittable = fs.flatMap(f => f[0] === 'local' && f[2] === 'split' && contains(f[1])(reached) && !contains(f[1])(bad) ? [f[1]] : [])
    const pureSites = stringSet(allSites.flatMap(([id, , pure]) => pure ? [id] : []))
    /**
     * The values that each local takes, from where, the last one first: a
     * list grows by one with no copy of the rest.
     */
    const taken = fs.flatMap(f => f[0] === 'def' && contains(f[1])(reached) ? [f] : []).reduce((/** @type {OrderedMap<List<_Source>>} */ m, [, target, from]) =>
        setReplace(target)(/** @type {List<_Source>} */ ({ first: from, tail: at(target)(m) }))(m), null)
    /** The values that each local takes, from where, in order. */
    const sources = fromEntries(map(inOrder)(entries(taken)))
    /**
     * One round: what is left after removing what a fact keeps, given the
     * locals, their keys, and the objects that are still left.
     *
     * @type {(locals: readonly (readonly [string, readonly string[]])[], sites: readonly string[]) => _Split}
     */
    const round = (locals, sites) => {
        const keysBy = fromEntries(locals)
        const siteSet = stringSet(sites)
        /** @type {(s: _Source) => readonly string[] | null} */
        const keys = s => s[0] === 'opaque' ? null
            : s[0] === 'site' ? (contains(s[1])(siteSet) ? s[2] : null)
            : at(s[1])(keysBy)
        /** @type {(read: readonly [string, string, readonly _Source[]]) => boolean} */
        const isOk = ([, key, from]) => from.length > 0 && from.every(s => {
            const k = keys(s)
            return k !== null && k.includes(key) && (s[0] !== 'site' || contains(s[1])(pureSites))
        })
        const checked = reads.map(r => /** @type {const} */ ([r, isOk(r)]))
        // each source that is used where it may not be split
        const keptSet = stringSet([
            ...defs.flatMap(([, target, from]) => at(target)(keysBy) === null ? [sourceText(from)] : []),
            ...checked.flatMap(([[, , from], isFine]) => isFine ? [] : from.map(sourceText)),
        ])
        /** @type {(text: string) => boolean} */
        const isKept = text => contains(text)(escaped) || contains(text)(keptSet)
        const nextSites = sites.filter(id => !isKept(sourceText(['site', id, []])))
        const nextLocals = locals.flatMap(([id]) => {
            // a local has keys from what it takes
            const from = assertNotNullish(at(id)(sources))
            const ks = from.map(keys)
            const [first] = ks
            // every value that the local takes has keys, the same ones
            return first === undefined || first === null || isKept(sourceText(['bind', id]))
                || ks.some(k => k === null || keyText(k) !== keyText(first))
                ? [] : [/** @type {const} */ ([id, first])]
        })
        return { locals: nextLocals, sites: nextSites, reads: checked.flatMap(([[id], isFine]) => isFine ? [id] : []) }
    }
    /** The fixed point of `round`. @type {(s: _Split) => _Split} */
    const settle = s => {
        const next = round(s.locals, s.sites)
        return next.locals.length === s.locals.length && next.sites.length === s.sites.length && next.reads.length === s.reads.length ? next : settle(next)
    }
    /** The keys of each local, from the objects that reach it, a round at a time. @type {(locals: readonly (readonly [string, readonly string[] | null])[]) => readonly (readonly [string, readonly string[] | null])[]} */
    const learn = locals => {
        const keysBy = fromEntries(locals)
        const next = locals.map(([id, known]) => {
            if (known !== null) { return /** @type {const} */ ([id, known]) }
            const found = assertNotNullish(at(id)(sources)).map(s => s[0] === 'site' ? s[2] : s[0] === 'bind' ? at(s[1])(keysBy) : null).find(k => k !== null)
            return /** @type {const} */ ([id, found ?? null])
        })
        return next.filter(([, k]) => k !== null).length === locals.filter(([, k]) => k !== null).length ? next : learn(next)
    }
    const learned = learn(splittable.map(id => /** @type {const} */ ([id, null])))
    const start = learned.flatMap(([id, k]) => k === null ? [] : [/** @type {const} */ ([id, k])])
    return settle({ locals: start, sites: allSites.map(([id]) => id), reads: reads.map(([id]) => id) })
}

// the rewrite

/**
 * An object that stays one, with its values in their order replaced.
 *
 * @type {(t: Term, values: readonly Term[]) => Term}
 */
const withValues = (t, values) => {
    const [form, built] = assertNotNullish(chainOf(t))
    /** @type {(b: Term, j: number) => Term} */
    const pushed = (b, j) => b[0] === 'call' && b[1] === form.module && b[2] === form.put
        ? ['call', form.module, form.put, [pushed(b[3][0], j - 1), b[3][1], values[Number(j - 1)]]]
        : b
    const chain = pushed(built, values.length)
    if (t[0] === 'call') { return ['call', 'Arrays', 'object_seal', [chain]] }
    const [, , arms] = /** @type {readonly ['match', Term, Match[2]]} */ (t)
    return ['match', ['call', 'Containers', 'seal', [chain]], arms]
}

/**
 * A function's body with what `split` says split: `rewrite` of a term at
 * `path`, whose value is read at the key `key`, or used as it is where
 * `key` is `null`. Binder claims are threaded as a list of spelling →
 * origin; a hit means an existing binder or a spelling this rewrite would
 * bind twice in overlapping scopes (nested `let` / loop parameter). Match
 * arms each claim from the parent state alone, so disjoint arms may share
 * a spelling. Sibling product fields and call/op arguments do the same:
 * each starts from the parent claims; only collision flags combine. A
 * non-split `let`'s body likewise starts from the parent claims: the
 * initializer's binders do not outlive it. Match arms start from the
 * parent claims (not the operand's); a loop's non-split initializers and
 * moved site fields start from the pre-loop claim state (not the body's
 * loop-part claims — those parts are not in scope in initializer
 * expressions), and sibling non-split initializers each start from that
 * state (OR hits only). A split initializer's moved chain is hoisted ahead
 * of the loop, so its binders still see the loop-part claims. A moved
 * chain's `let` initializer starts from the pre-rest claims (OR hits
 * only). A split `let`'s part binders and a split loop's parameter parts
 * are claimed before the body, so an arm that would reuse an enclosing
 * generated spelling still hits. Sibling non-split `br` state fields each
 * start from the pre-field claims (OR hits only); split `br` fields still
 * reuse `part` spellings without claiming. Reads of a part do not claim.
 *
 * @typedef {readonly (readonly [string, string])[]} _Claimed
 * @typedef {readonly [_Claimed, boolean]} _ClaimSt
 *
 * @type {(reads: _Reads, split: _Split, existing: readonly string[], taken: readonly string[], widens: readonly string[], fullAny: readonly string[]) => (t: Term, path: string, env: _Env, key: string | null, st: _ClaimSt) => readonly [Term, _ClaimSt]}
 */
const rewrite = (reads, split, existing, taken, widens, fullAny) => {
    const [get, dynamic] = reads
    /** The keys of a local that the pass splits, by its path. @type {(id: string) => readonly string[] | null} */
    const keysAt = id => split.locals.find(([x]) => x === id)?.[1] ?? null
    /** Claim `n` as a binder from `origin`, or mark a collision. A spelling
     * already claimed — even from the same origin — hits: nested scopes
     * would bind it twice (`s/t` before a loop and again on a `br`). */
    /** @type {(st: _ClaimSt, n: string, origin: string) => _ClaimSt} */
    const claim = (st, n, origin) => {
        const [claimed, hit] = st
        if (existing.includes(n) || claimed.find(([k]) => k === n) !== undefined) { return [claimed, true] }
        return [[...claimed, [n, origin]], hit]
    }
    /** The spelling of a split local's value at a key (no claim). @type {(name: string, key: string) => string} */
    const part = (name, key) => `${name}.${escape(key)}`
    /** Claim the part spelling as a binder of `(name, key)`. @type {(st: _ClaimSt, name: string, key: string) => readonly [string, _ClaimSt]} */
    const bindPart = (st, name, key) => {
        const n = part(name, key)
        return [n, claim(st, n, `${name}\u0000${key}`)]
    }
    const toAny = asGet(dynamic, taken, fullAny)
    /** @type {(t: Term, path: string, env: _Env, key: string | null, st: _ClaimSt) => readonly [Term, _ClaimSt]} */
    const go = (t, path, env, key, st) => {
        /**
         * A chain of `let`s that makes a split local's value, `prefix/` before
         * each name it binds, and what `end` makes of the value at each key
         * where the chain ends. What `end` writes stands inside the chain, whose
         * names no other name is, and reads the scope around it.
         * `exprSt` is the claim list for expression-local scopes inside the
         * chain (site field values): hoisted chain binders are mirrored into
         * it, while callers may start it without binders the fields must not
         * see (loop-part claims). Defaults to `st`.
         *
         * @type {(t: Term, path: string, env: _Env, prefix: string, end: (values: readonly (readonly [string, Term])[], st: _ClaimSt) => readonly [Term, _ClaimSt], st: _ClaimSt, exprSt?: _ClaimSt) => readonly [Term, _ClaimSt]}
         */
        const moved = (t, path, env, prefix, end, st, exprSt = st) => {
            if (t[0] === 'let') {
                const name = `${prefix}/${escape(t[1])}`
                const origin = `${prefix}\u0000${t[1]}`
                // hoisted binder: claim on `st` (may include loop parts) and
                // mirror onto `exprSt` so site fields still see the chain
                const st1 = claim(st, name, origin)
                const expr1 = claim([exprSt[0], false], name, origin)
                const hit1 = st1[1] || exprSt[1] || expr1[1]
                const [rest, st2] = moved(t[3], `${path}/b`, bind(env, [t[1], path, name]), prefix, end, [st1[0], hit1], [expr1[0], hit1])
                // initializer from pre-rest claims: rest's binders are a
                // sibling expression scope (OR hits only)
                if (keysAt(path) === null) {
                    const [value, [, hitV]] = go(t[2], `${path}/v`, env, null, [st1[0], false])
                    return [['let', name, value, rest], [st2[0], st2[1] || hitV]]
                }
                return moved(t[2], `${path}/v`, env, name, (values, stV) => values.reduceRight(
                    (acc, [k, x]) => {
                        const [body, stB] = acc
                        const [binder, stC] = bindPart(stB, name, k)
                        return /** @type {const} */ ([['let', binder, toAny(x), body], stC])
                    },
                    /** @type {readonly [Term, _ClaimSt]} */ ([rest, [st2[0], st2[1] || stV[1]]]),
                ), [st1[0], false], [expr1[0], false])
            }
            // a prior round may have left the site under a pass-owned widen `block`
            if (isWidenBlock(widens, t)) {
                return moved(/** @type {readonly ['block', string, Type, Term]} */ (t)[3], path, env, prefix, end, st, exprSt)
            }
            const site = siteOf(widens, t)
            if (site !== null) {
                // sibling field values: expression-local (exprSt has chain
                // binders, not loop parts); OR hits
                const [values, hit] = site.reduce(
                    (acc, [k, x], j) => {
                        const [done, hitA] = acc
                        const [v, [, hitB]] = go(x, `${path}/s${j}`, env, null, [exprSt[0], false])
                        return /** @type {const} */ ([[...done, /** @type {const} */ ([k, v])], hitA || hitB])
                    },
                    /** @type {readonly [readonly (readonly [string, Term])[], boolean]} */ ([[], st[1]]),
                )
                return end(values, [st[0], hit])
            }
            // a split local, as `solve` leaves only these at the end of a chain: its parts
            const local = assertNotNullish(localOf(env, /** @type {readonly ['get', string]} */ (t)[1]))
            return end(assertNotNullish(keysAt(local[1])).map(k => /** @type {const} */ ([k, /** @type {Term} */ (['get', part(local[2], k)])])), st)
        }
        // Before `siteOf`: it peels pass-owned widen blocks, and a `block`
        // must keep its wrapper while its body is walked.
        if (t[0] === 'block') {
            const [body, st1] = go(t[3], `${path}/b`, label_(env, [t[1], null]), key, st)
            return [['block', t[1], t[2], body], st1]
        }
        const site = siteOf(widens, t)
        if (site !== null && key !== null) {
            const at = site.findIndex(([k]) => k === key)
            const [v, st1] = go(site[Number(at)][1], `${path}/s${at}`, env, null, st)
            return [toAny(v), st1]
        }
        if (site !== null) {
            // sibling field values: each from parent claims; OR hits
            const [values, hit] = site.reduce(
                (acc, [, x], j) => {
                    const [done, hitA] = acc
                    const [v, [, hitB]] = go(x, `${path}/s${j}`, env, null, [st[0], false])
                    return /** @type {const} */ ([[...done, v], hitA || hitB])
                },
                /** @type {readonly [readonly Term[], boolean]} */ ([[], st[1]]),
            )
            return [withValues(t, values), [st[0], hit]]
        }
        const read = readOf(get, t)
        if (read !== null && split.reads.includes(path)) { return go(read[0], `${path}/0`, env, read[1], st) }
        switch (t[0]) {
            case 'get': {
                const local = localOf(env, t[1])
                return [local === undefined ? t : key !== null ? ['get', part(local[2], key)] : ['get', local[2]], st]
            }
            case 'let': {
                const keys = keysAt(path)
                if (keys === null) {
                    const [value, st1] = go(t[2], `${path}/v`, env, null, st)
                    // a read that is now a split local's part: the local is that part, with no copy of it
                    return value[0] === 'get' && t[2][0] !== 'get'
                        ? go(t[3], `${path}/b`, bind(env, [t[1], path, value[1]]), key, st1)
                        : (() => {
                            // initializer binders do not outlive the let: body
                            // starts from parent claims; OR hits only
                            const [body, [, hitB]] = go(t[3], `${path}/b`, bind(env, [t[1], path, t[1]]), key, [st[0], false])
                            return /** @type {const} */ ([['let', t[1], value, body], [st[0], st1[1] || hitB]])
                        })()
                }
                return moved(t[2], `${path}/v`, env, t[1], (values, stV) => {
                    // claim part binders before the body so a match arm that
                    // would generate the same spelling hits against them
                    const [named, stC] = values.reduce(
                        (acc, [k, x]) => {
                            const [done, stA] = acc
                            const [binder, stB] = bindPart(stA, t[1], k)
                            return /** @type {const} */ ([[...done, /** @type {const} */ ([binder, x])], stB])
                        },
                        /** @type {readonly [readonly (readonly [string, Term])[], _ClaimSt]} */ ([[], stV]),
                    )
                    const [body, stB] = go(t[3], `${path}/b`, bind(env, [t[1], path, t[1]]), key, stC)
                    return named.reduceRight(
                        (acc, [binder, x]) => {
                            const [b, stA] = acc
                            return /** @type {const} */ ([['let', binder, toAny(x), b], stA])
                        },
                        /** @type {readonly [Term, _ClaimSt]} */ ([body, stB]),
                    )
                }, st)
            }
            case 'match': {
                const [operand, [, hitOp]] = go(t[1], `${path}/e`, env, null, st)
                // each arm claims from the parent state alone: the operand's
                // binders do not outlive it, and disjoint arms may share a
                // spelling; arm claims are not merged into the continuation
                const [arms, hitArms] = t[2].reduce(
                    (acc, [variants, binder, x], j) => {
                        const [done, hit] = acc
                        const [body, [, hitBody]] = go(x, `${path}/a${j}`, binder === null ? env : bind(env, [binder, `${path}/a${j}x`, binder]), key, [st[0], false])
                        return /** @type {const} */ ([[...done, /** @type {const} */ ([variants, binder, body])], hit || hitBody])
                    },
                    /** @type {readonly [Match[2], boolean]} */ ([[], hitOp || st[1]]),
                )
                return [['match', operand, arms], [st[0], hitArms]]
            }
            case 'loop': {
                const params = t[2].map(([k], j) => /** @type {_Local} */ ([k, `${path}#${j}`, k]))
                const inner = label_(params.reduce(bind, env), [t[1], params])
                // claim split parameter parts before the body so a match arm
                // that would generate the same spelling hits against them
                const [claimedParams, stClaim] = t[2].reduce(
                    (acc, [k], j) => {
                        const [done, stA] = acc
                        const keys = keysAt(`${path}#${j}`)
                        if (keys === null) { return /** @type {const} */ ([[...done, null], stA]) }
                        const [parts, stB] = keys.reduce(
                            (accP, key2) => {
                                const [doneP, stP] = accP
                                const [binder, stC] = bindPart(stP, k, key2)
                                return /** @type {const} */ ([[...doneP, binder], stC])
                            },
                            /** @type {readonly [readonly string[], _ClaimSt]} */ ([[], stA]),
                        )
                        return /** @type {const} */ ([[...done, parts], stB])
                    },
                    /** @type {readonly [readonly (readonly string[] | null)[], _ClaimSt]} */ ([[], st]),
                )
                const [body, [, hitBody]] = go(t[3], `${path}/b`, inner, key, stClaim)
                /** The loop, its split parameters' chains moved before it, from the `j`th on.
                 * Non-split initializers and site field values see `st` (pre-loop
                 * claims): split parameter parts are body-scope only. A split
                 * initializer's `moved` chain is hoisted ahead of the loop, so
                 * its binders use `stClaim` and still collide with loop parts;
                 * only expression-local scopes inside the chain use `st`. */
                /** @type {(j: number, env: _Env, done: readonly (readonly [string, Type, Term])[], hit: boolean) => readonly [Term, _ClaimSt]} */
                const from = (j, e, done, hit) => {
                    if (j === t[2].length) { return [['loop', t[1], done, body], [st[0], hit]] }
                    const [k, type, first] = t[2][Number(j)]
                    const keys = keysAt(`${path}#${j}`)
                    if (keys === null) {
                        const [v, [, hitV]] = go(first, `${path}/f${j}`, e, null, [st[0], false])
                        return from(j + 1, e, [...done, [k, type, v]], hit || hitV)
                    }
                    return moved(first, `${path}/f${j}`, e, k, (values, stV) => {
                        // parts already claimed for the body; reuse their spellings
                        const claimed = /** @type {readonly string[]} */ (claimedParams[Number(j)])
                        const params2 = values.map(([key2, x], i) => /** @type {const} */ ([claimed[Number(i)], dynamic, x]))
                        return from(j + 1, e, [...done, ...params2], stV[1])
                    }, [stClaim[0], hit], [st[0], false])
                }
                const [loopTerm, [, hitInit]] = from(0, env, [], st[1])
                return [loopTerm, [st[0], hitInit || hitBody]]
            }
            case 'br': {
                const target = env.labels.find(([k]) => k === t[1])
                const params = target === undefined ? null : target[1]
                const e = t[2]
                if (params === null || e[0] !== 'make') {
                    const [v, st1] = go(e, `${path}/v`, env, null, st)
                    return [['br', t[1], v], st1]
                }
                // Sibling non-split state fields each start from the current
                // claim list (OR hits only); prior split-moved binders stay.
                /** The `br`, the split parameters' chains moved before it, from the `j`th field on. @type {(j: number, env: _Env, done: readonly (readonly [string, Term])[], st: _ClaimSt) => readonly [Term, _ClaimSt]} */
                const from = (j, ee, done, stF) => {
                    if (j === e[1].length) { return [['br', t[1], ['make', done]], stF] }
                    const [k, x] = e[1][Number(j)]
                    const p = params.find(([name]) => name === k)
                    const keys = p === undefined ? null : keysAt(p[1])
                    if (keys === null) {
                        const [v, [, hitV]] = go(x, `${path}/v${j}`, ee, null, [stF[0], false])
                        return from(j + 1, ee, [...done, [k, v]], [stF[0], stF[1] || hitV])
                    }
                    return moved(x, `${path}/v${j}`, ee, k, (values, stV) => {
                        // field names match the loop parameters already claimed
                        const fields = values.map(([key2, y]) => /** @type {const} */ ([part(k, key2), y]))
                        return from(j + 1, ee, [...done, ...fields], stV)
                    }, stF)
                }
                return from(0, env, [], st)
            }
            case 'op': {
                // sibling args: each from parent claims; OR hits
                const [args, hit] = t[2].reduce(
                    (acc, x, j) => {
                        const [done, hitA] = acc
                        const [v, [, hitB]] = go(x, `${path}/${j}`, env, null, [st[0], false])
                        return /** @type {const} */ ([[...done, v], hitA || hitB])
                    },
                    /** @type {readonly [readonly Term[], boolean]} */ ([[], st[1]]),
                )
                return [t[3] === undefined ? ['op', t[1], args] : ['op', t[1], args, t[3]], [st[0], hit]]
            }
            case 'call': {
                // sibling args: each from parent claims; OR hits
                const [args, hit] = t[3].reduce(
                    (acc, x, j) => {
                        const [done, hitA] = acc
                        const [v, [, hitB]] = go(x, `${path}/${j}`, env, null, [st[0], false])
                        return /** @type {const} */ ([[...done, v], hitA || hitB])
                    },
                    /** @type {readonly [readonly Term[], boolean]} */ ([[], st[1]]),
                )
                return [['call', t[1], t[2], args], [st[0], hit]]
            }
            case 'call_ref': {
                // callee and args are sibling expressions
                const [all, hit] = [t[1], ...t[2]].reduce(
                    (acc, x, j) => {
                        const [done, hitA] = acc
                        const [v, [, hitB]] = go(x, `${path}/${j}`, env, null, [st[0], false])
                        return /** @type {const} */ ([[...done, v], hitA || hitB])
                    },
                    /** @type {readonly [readonly Term[], boolean]} */ ([[], st[1]]),
                )
                const [c, ...args] = all
                return [['call_ref', c, args], [st[0], hit]]
            }
            case 'make': {
                // sibling product fields: each from parent claims; OR hits
                const [fields, hit] = t[1].reduce(
                    (acc, [k, x], j) => {
                        const [done, hitA] = acc
                        const [v, [, hitB]] = go(x, `${path}/${j}`, env, null, [st[0], false])
                        return /** @type {const} */ ([[...done, /** @type {const} */ ([k, v])], hitA || hitB])
                    },
                    /** @type {readonly [readonly (readonly [string, Term])[], boolean]} */ ([[], st[1]]),
                )
                return [['make', fields], [st[0], hit]]
            }
            case 'field': {
                const [v, st1] = go(t[1], `${path}/0`, env, null, st)
                return [['field', v, t[2]], st1]
            }
            case 'variant': {
                const [v, st1] = go(t[3], `${path}/0`, env, null, st)
                return [['variant', t[1], t[2], v], st1]
            }
            default: { return [t, st] }
        }
    }
    return go
}

/**
 * A function with what it only reads back split, once: the function itself
 * where nothing is. `widens` are labels prior rounds of `settled` introduced
 * — only those blocks may be peeled to find a site.
 *
 * @type {(reads: _Reads, widens: readonly string[]) => (f: Fn) => Fn}
 */
const once = (reads, widens) => f => {
    const [get] = reads
    if (!mayOffer(get)(f.body)) { return f }
    const env = f.params.reduce((e, [k]) => bind(e, [k, `param/${k}`, k]), top)
    // what the function answers leaves it
    const [from, inner] = facts(get, widens)(f.body, 'f', env, true)
    const fs = toArray(inner)
    if (!fs.some(offered)) { return f }
    const params = f.params.map(([k]) => /** @type {_Fact} */ (['local', `param/${k}`, 'other']))
    const split = solve([...params, ...fs, ...from.map(s => /** @type {_Fact} */ (['escape', s]))])
    if (split.locals.length === 0 && split.reads.length === 0) { return f }
    const existing = [...f.params.map(([k]) => k), ...bound(f.body)]
    // `return` is always open; each wrap also avoids labels inside its term
    const taken = [...labelsOf(f.body), 'return']
    // parameters of full `any` already answer get; do not wrap their gets
    const fullAny = f.params.filter(([, ty]) => isFullAny(ty)).map(([k]) => k)
    const [body, [, hit]] = rewrite(reads, split, existing, taken, widens, fullAny)(f.body, 'f', env, null, [[], false])
    return hit ? f : { ...f, body }
}

/**
 * A function with what it only reads back split, until nothing more is:
 * an object that another holds is read back once the outer one is split.
 * Labels that appear in the body only after a round are owned by the pass
 * for later peels (a round may introduce several when widens nest).
 *
 * @type {(reads: _Reads) => (f: Fn) => Fn}
 */
const settled = reads => {
    /** @type {(f: Fn, widens: readonly string[]) => Fn} */
    const go = (f, widens) => {
        const next = once(reads, widens)(f)
        if (next === f) { return f }
        const before = labelsOf(f.body)
        const introduced = labelsOf(next.body).filter((l, i, all) => !before.includes(l) && all.indexOf(l) === i)
        return go(next, [...widens, ...introduced])
    }
    return f => go(f, [])
}

/**
 * The records pass of a module, where `get` names L1's `get` among its
 * functions and `dynamic` is the type that it answers, a value of unknown
 * kind: each function's body with the objects that it only reads back
 * split into locals. The pass takes that type from who runs it, and so
 * names no runtime's.
 *
 * @type {(get: string, dynamic: Type) => (m: Module) => Split<Module>}
 */
export const recordsSplit = (get, dynamic) => {
    const settledOf = settled([get, dynamic])
    return m => splitMap(([name, f]) => /** @type {const} */ ([name, settledOf(f)]), m.functions, functions => done({ ...m, functions }))
}

/** {@link recordsSplit}, one part after another. @type {(get: string, dynamic: Type) => (m: Module) => Module} */
export const records = (get, dynamic) => m => settleSplit(recordsSplit(get, dynamic)(m))
