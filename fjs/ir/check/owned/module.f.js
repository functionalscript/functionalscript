/**
 * The check of the owned stage, which the [checker](../module.f.js) runs on
 * a module once it has typed it: each owned value is consumed once on every
 * path, and no borrow outlives what it leans on
 * ([definition.md: Stages](../../../../doc/sasha-gil/ir/definition.md#stages)).
 * The [lifetime pass](../../lifetime/module.f.js) writes the owned stage
 * from the plain one, and a person may write it too, as the proofs do.
 *
 * - **A value of a sealed type is owned or borrowed.** A call answers an
 *   owned one where its result is of a sealed type. An `own` parameter is
 *   owned, and any other parameter borrows. A borrow leans on the owned
 *   locals that it was lent from, and a parameter's borrow leans on none,
 *   since the parameter outlives the body.
 * - **A value is consumed where something takes it over**: an `own`
 *   parameter, a `let` or a loop's parameter that binds it, and a function
 *   or a region that gives it as its value. A `get` of an owned local there
 *   moves it, and anywhere else it lends it. An owned value that nothing
 *   takes over is refused: a module binds it first. So is one that an
 *   argument, a first value or a next value gives before another that may
 *   leave, by a `br` out of the call or the loop, which would leave the
 *   value behind: a module binds the one that leaves first.
 * - **A borrow does not outlive what it leans on.** A use of a borrow after
 *   an owned local that it leans on was consumed is refused, and so is a
 *   call that lends a local to one parameter and consumes it with another.
 * - **Every path agrees.** The arms of a `match` that complete, and the
 *   exits of a `block`, leave the same owned locals alive and agree on
 *   owning their value. A `br` leaves the regions between it and its label,
 *   so it consumes what they own first. A call that answers `never`, as a
 *   throw does, leaves the function, so it consumes what the function owns
 *   first, but what it borrows, and a `trap` abandons everything.
 * - **A loop owns or borrows each parameter, as its first value is.** A `br`
 *   that repeats gives an owned parameter an owned value, and a borrowed one
 *   a borrow that leans on no more than its first value did. It consumes
 *   what the iteration owns, the parameters included, and nothing that was
 *   alive before the loop.
 * - **A copy value is plain.** A value of a sealed type whose variants its
 *   interface names as copy is neither owned nor borrowed, as a float is,
 *   so it needs no `dup` and no `drop`, and a parameter that owns its
 *   argument takes it. So is the name of an arm of a `match` that narrows
 *   its operand to copy variants.
 * - **An address-free pack is plain** too: a short string or a short bigint
 *   sealed from its bits ([`check/pack`](../pack/module.f.js)) holds no
 *   block, so it is no leak where nothing drops it, a drop of it gives up
 *   nothing, and a function that lends may answer it.
 * - **`release` takes its operand over**, as an `own` parameter does,
 *   and gives its bits, which are plain: the lifetime pass writes it in
 *   `self.drop(release(x))`, the drop of a counted type that the module
 *   defines, whose `drop` works on bits, and the module writes it to end
 *   an owner of a linear type that it defines.
 * - **A `match` lends its operand**, and the name of an arm is a borrow of
 *   it.
 * - **A product takes its fields as its context takes it.** One that a
 *   `let`, a region or a `br` takes over takes over each field, as a `let`
 *   does, so it owns what it takes and borrows what a field borrows; one
 *   that is only read borrows its fields. A `let` of a product binds a
 *   product local, each of whose fields is a local of its own, named
 *   `p[k]` after the product `p` and the field `k`: a `field` of it is that
 *   local, which moves where its context takes it over and is lent
 *   anywhere else, and each field that it owns is consumed by the end of
 *   the `let`, as an owned local is. A `get` of the product is a product of
 *   its fields' locals. So a borrow of one field leans on that field's
 *   owner only. No parameter of a loop is a product that holds a counted
 *   value.
 * - **A function that `lends` answers a borrow.** A call of one is a borrow
 *   of what its borrowed arguments lean on, which its caller copies where
 *   it keeps it, and the function's end borrows its value, since an owned
 *   one would never be dropped. A slot function's lend seals a word that a
 *   slot keeps owning: a borrow that leans on nothing.
 * - **A constant is a borrow that leans on nothing**, since nothing drops
 *   it, and its term gives it an owned value, as a function's body gives
 *   an owned result. So is a string literal, which the module makes once.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { Split } from '../../split/types.ts'
 * @import { Checked, ConstantOf, FunctionOf, Interface, LoopParamOf, Signature, Type, Typed, TypedArm } from '../../types.ts'
 * @import { Names, Row } from '../../names/types.ts'
 * @import { RefMap } from '../../../types/ref_map/types.ts'
 * @import { _End, _Env, _Exits, _Label, _Local, _Mode, _Out, _Seq, _Value, _Walk, _Ways } from './private.ts'
 */

import { assert, assertNotNullish } from '../../../asserts/module.f.js'
import { error, ok, okList } from '../../../types/result/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { at, empty, entries, fromEntries, remove, setReplace } from '../../../types/ordered_map/module.f.js'
import { done, splitMap } from '../../split/module.f.js'
import { equal, fieldName, interfacesOf, isCopy, isLocalName, isOwn, never } from '../../module.f.js'
import { among, changedBetween, either, has, holding, inOrder, list, newSince, none, noRow, of, put, rowOf, take, without } from '../../names/module.f.js'
import { shortBigintPack, stringPack } from '../pack/module.f.js'
import { empty as noRefs } from '../../../types/ref_map/module.f.js'
import { concat } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'

// names, for a message

/** `x is`, or `x, y are`, for a message. @type {(names: readonly string[]) => string} */
const are = names => `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'}`

// values

/** @type {_Value} */
const plain = ['plain']

/** @type {_Value} */
const owned = ['owned']

/** No owned local. @type {readonly string[]} */
const nothing = []

/** Whether a term reads a word of the target's memory, as a slot function's lend seals it. @type {(t: Typed) => boolean} */
const isSlotRead = ([, t]) => t[0] === 'call' && t[1] === 'Memory' && t[2] === 'load64'

/** The owned locals that a value leans on: a borrow's, a product's fields', and none for any other value. @type {(v: _Value) => Names} */
const rootsOf = v => v[0] === 'borrowed' ? v[1] : v[0] === 'product' ? v[1].reduce((r, [, x]) => either(r, rootsOf(x)), none) : none

/** The owned locals that some values lean on. @type {(vs: readonly _Value[]) => Names} */
const rootsOfAll = vs => vs.reduce((r, v) => either(r, rootsOf(v)), none)

/** The first of the owned locals that some values lean on that is not alive, or `undefined`. @type {(vs: readonly _Value[], alive: Row) => string | undefined} */
const goneOf = (vs, alive) => vs.reduce(
    /** @type {(found: string | undefined, v: _Value) => string | undefined} */
    (found, v) => found ?? list(rootsOf(v)).find(x => !holding(alive, x)),
    undefined)

/** A borrow that leans on nothing. @type {_Value} */
const rootless = ['borrowed', none]

/** Whether a value owns something that its taker consumes: it is owned, or a product with a field that is. @type {(v: _Value) => boolean} */
const owns = v => v[0] === 'owned' || (v[0] === 'product' && v[1].some(([, x]) => owns(x)))

/** The name of the local that a field `key` of the product local `p` is. @type {(p: string, key: string) => string} */
const partOf = fieldName

/** The owned locals that a local leans on: a borrow's, and none for any other local. @type {(l: _Local) => Names} */
const leansOn = l => l[0] === 'borrow' ? l[1] : none

/** The local that binds a value that is no product of a counted value: it owns the value, borrows it, or is plain. @type {(v: _Value) => _Local} */
const localOf = v => v[0] === 'owned' ? ['own'] : v[0] === 'borrowed' ? ['borrow', v[1]] : ['plain']

/**
 * The locals that bind a value to a name, outermost first: the name, and
 * where the value is a product, the name a product local and each field a
 * local of its own, which owns, borrows or is plain as the field is.
 *
 * @type {(name: string, v: _Value) => readonly (readonly [string, _Local])[]}
 */
const bindingsOf = (name, v) => v[0] !== 'product' ? [[name, localOf(v)]]
    : [[name, ['parts', v[1].map(([k]) => k)]], ...v[1].flatMap(([k, x]) => bindingsOf(partOf(name, k), x))]

/** The names among locals that own their value. @type {(ls: readonly (readonly [string, _Local])[]) => readonly string[]} */
const ownedOf = ls => ls.flatMap(([k, l]) => l[0] === 'own' ? [k] : [])

/**
 * The name of the local that a term names: a `get`'s, or of a field of a
 * product local, `p[k]`, at any depth. `null` for any other term.
 *
 * @type {(env: _Env, t: Typed) => string | null}
 */
const nameOf = (env, [, t]) => {
    if (t[0] === 'get') { return t[1] }
    if (t[0] !== 'field') { return null }
    const p = nameOf(env, t[1])
    const l = p === null ? undefined : at(p)(env.locals)
    return p !== null && l !== undefined && l !== null && l[0] === 'parts' ? partOf(p, t[2]) : null
}

/** Whether a value of a type holds a counted value: a sealed type that is not copy, or a product with a field that holds one. @type {(imports: OrderedMap<Interface>) => (t: Type) => boolean} */
const holds = imports => t => t[0] === 'sealed'
    ? !isCopy(assertNotNullish(assertNotNullish(at(t[1])(imports)).types.find(([k]) => k === t[2]))[1], t)
    : t[0] === 'product' && t[1].some(([, x]) => holds(imports)(x))

/** @type {(next: Row | null, value: _Value, exits: _Exits) => _Out} */
const out = (next, value, exits) => ({ next, value, exits })

// exits

/**
 * The exits of two terms, the first term's first: the one with fewer
 * labels is added to the other, label by label.
 *
 * @type {(a: _Exits, b: _Exits) => _Exits}
 */
const bothExits = (a, b) => {
    if (a === null) { return b }
    if (b === null) { return a }
    const into = a.count >= b.count ? a : b
    const from = a.count >= b.count ? b : a
    return toArray(entries(from.by)).reduce(
        /** @type {(r: NonNullable<_Exits>, e: readonly [string, List<_End>]) => NonNullable<_Exits>} */
        (r, [label, ends]) => {
            const there = at(label)(r.by)
            const known = there !== null && there !== undefined
            const all = !known ? ends : from === b ? concat(there)(ends) : concat(ends)(there)
            return { by: setReplace(label)(all)(r.by), count: known ? r.count : r.count + 1 }
        },
        into)
}

/** One exit to a block. @type {(label: string, end: _End) => _Exits} */
const oneExit = (label, end) => ({ by: setReplace(label)(/** @type {List<_End>} */ ([end]))(empty), count: 1 })

/** The exits to one block, in their order, and the exits to the others. @type {(exits: _Exits, label: string) => readonly [readonly _End[], _Exits]} */
const exitsTo = (exits, label) => {
    if (exits === null) { return [[], null] }
    const ends = at(label)(exits.by)
    if (ends === null || ends === undefined) { return [[], exits] }
    return [toArray(ends), exits.count === 1 ? null : { by: remove(label)(exits.by), count: exits.count - 1 }]
}

// how a term may be left

/** A term that nothing leaves. @type {_Ways} */
const stays = { labels: none, throws: false }

/** A term that a call which answers `never` leaves, as a throw does. @type {_Ways} */
const thrown = { labels: none, throws: true }

/** How either of two terms may be left. @type {(a: _Ways, b: _Ways) => _Ways} */
const orWays = (a, b) => a === stays ? b : b === stays ? a : { labels: either(a.labels, b.labels), throws: a.throws || b.throws }

/**
 * How a term may be left before it gives its value, and every term in it
 * that may be left noted with how, so that each is found once however
 * often the check asks.
 *
 * @type {(memo: RefMap, x: Typed) => readonly [_Ways, RefMap]}
 */
const waysIn = (memo, x) => {
    const [type, t] = x
    /** @type {(ts: readonly Typed[]) => readonly [_Ways, RefMap]} */
    const all = ts => {
        let ways = stays
        let m = memo
        for (const y of ts) {
            const [w, m1] = waysIn(m, y)
            ways = orWays(ways, w)
            m = m1
        }
        return [ways, m]
    }
    /** @type {(found: readonly [_Ways, RefMap], own: _Ways) => readonly [_Ways, RefMap]} */
    const noted = ([ways, m], own) => {
        const w = orWays(ways, own)
        // most terms are left by nothing, and a term that is not noted is one of those
        return [w, w === stays ? m : m(x, w)[1]]
    }
    switch (t[0]) {
        case 'let': { return noted(all([t[2], t[3]]), stays) }
        case 'op': { return noted(all(t[2]), stays) }
        case 'call': { return noted(all(t[3]), equal(type, never) ? thrown : stays) }
        case 'call_ref': { return noted(all([t[1], ...t[2]]), equal(type, never) ? thrown : stays) }
        case 'make': { return noted(all(t[1].map(([, y]) => y)), stays) }
        case 'field': { return noted(all([t[1]]), stays) }
        case 'variant': { return noted(all([t[3]]), stays) }
        case 'match': { return noted(all([t[1], ...t[2].map(([, , body]) => body)]), stays) }
        case 'block': {
            const [ways, m] = all([t[3]])
            return noted([ways === stays ? stays : { labels: without(ways.labels, t[1]), throws: ways.throws }, m], stays)
        }
        case 'loop': {
            const [ways, m] = all([...t[2].map(([, , first]) => first), t[3]])
            return noted([ways === stays ? stays : { labels: without(ways.labels, t[1]), throws: ways.throws }, m], stays)
        }
        case 'br': { return noted(all([t[2]]), { labels: of([t[1]]), throws: false }) }
        default: { return [stays, memo] }
    }
}

/** How a term of the function may be left before it gives its value. @type {(env: _Env, x: Typed) => _Ways} */
const waysOf = (env, x) => {
    const [found] = env.ways(x)
    return found === undefined ? stays : /** @type {_Ways} */ (found)
}

/** Why a local of a name that a field's may be is refused. @type {(x: string) => string} */
const notLocal = x => `a local is named ${x}, and a name with [ is a field's`

/** A refusal, with the function's name. @type {(env: _Env, message: string) => Result<never, string>} */
const no = (env, message) => error(`${assertNotNullish(entry(env, 'name'))}: ${message}`)

/**
 * The join of the values of the paths that complete: owned where one is,
 * a borrow of what any leans on where one is, and for products of the same
 * fields, field by field. `null` where one owns a value and another borrows
 * it.
 *
 * @type {(vs: readonly _Value[]) => _Value | null}
 */
const joinValues = vs => {
    const products = vs.flatMap(v => v[0] === 'product' ? [v[1]] : [])
    if (products.length === vs.length) {
        const fields = products[0].map(([key], k) => /** @type {const} */ ([key, joinValues(products.map(fs => fs[Number(k)][1]))]))
        return fields.some(([, x]) => x === null) ? null : ['product', fields.map(([key, x]) => /** @type {const} */ ([key, assertNotNullish(x)]))]
    }
    const owning = vs.some(owns)
    // products are joined field by field above, so a value here borrows only where it is a borrow
    const borrowing = vs.some(v => v[0] === 'borrowed')
    return owning && borrowing ? null : owning ? owned : borrowing ? ['borrowed', rootsOfAll(vs)] : plain
}

/**
 * A local that one of two rows of alive locals holds and the other does
 * not, or `undefined`: the first of `x` that `alive` has not, or else the
 * first of `alive` that `x` has not. Both were made from one row, so only
 * the names that changed in either since they parted are looked at, unless
 * those are more than the rows hold.
 *
 * @type {(x: Row, alive: Row) => string | undefined}
 */
const differs = (x, alive) => {
    if (x === alive) { return undefined }
    const changed = changedBetween(x, alive, x.size + alive.size)
    return changed === null ? inOrder(x).find(k => !holding(alive, k)) ?? inOrder(alive).find(k => !holding(x, k))
        : among(x, changed).find(k => !holding(alive, k)) ?? among(alive, changed).find(k => !holding(x, k))
}

/**
 * The join of the ends of the paths that complete, the arms of a `match` or
 * the exits of a `block`: each leaves the same owned locals alive, and they
 * agree on owning their value. Their value is a borrow of what any of them
 * leans on. `null` stands for no path that completes, and a refusal names
 * a local that one path consumes and another does not, or says that one
 * path owns its value and another borrows it.
 *
 * @type {(ends: readonly _End[]) => Result<_End | null, readonly ['consumed', string] | readonly ['owning']>}
 */
const join = ends => {
    if (ends.length === 0) { return ok(null) }
    const [[alive]] = ends
    const differ = ends.reduce(
        /** @type {(found: string | undefined, end: _End) => string | undefined} */
        (found, [x]) => found ?? differs(x, alive),
        undefined)
    if (differ !== undefined) { return error(/** @type {const} */ (['consumed', differ])) }
    const value = joinValues(ends.map(([, v]) => v))
    return value === null ? error(/** @type {const} */ (['owning'])) : ok([alive, value])
}

/**
 * Terms in their order, each walked from the owned locals that the one
 * before leaves and as its mode says. Where one never completes, the rest
 * are never reached, and the sequence never completes either.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, ts: readonly (readonly [Typed, _Mode])[]) => Result<_Seq, string>}
 */
const sequence = (walk, env, alive, ts) => {
    // most terms have a part or two, which need no list
    if (ts.length === 0) { return ok({ owned: alive, results: [], exits: null }) }
    if (ts.length <= 2) {
        const a = walk(env, alive, ts[0][0], ts[0][1])
        if (a[0] === 'error') { return a }
        if (ts.length === 1 || a[1].next === null) { return ok({ owned: a[1].next, results: [a[1].value], exits: a[1].exits }) }
        const b = walk(env, a[1].next, ts[1][0], ts[1][1])
        return b[0] === 'error' ? b : ok({ owned: b[1].next, results: [a[1].value, b[1].value], exits: bothExits(a[1].exits, b[1].exits) })
    }
    /** @type {Row | null} */
    let now = alive
    /** @type {List<_Value>} */
    let results = null
    /** @type {_Exits} */
    let exits = null
    for (const [t, mode] of ts) {
        if (now === null) { break }
        const r = walk(env, now, t, mode)
        if (r[0] === 'error') { return r }
        now = r[1].next
        results = concat(results)([r[1].value])
        exits = bothExits(exits, r[1].exits)
    }
    return ok({ owned: now, results: toArray(results), exits })
}

/**
 * Where a part of a sequence leaves it, as `leaving` says, after a part
 * before it gave an owned value: the first part that owns, and the first
 * that leaves after it. `null` where no part does so.
 *
 * @type {(ts: readonly (readonly [Typed, _Mode])[], results: readonly _Value[], leaving: (x: Typed) => boolean) => readonly [number, number] | null}
 */
const strandedBy = (ts, results, leaving) => {
    const first = results.findIndex(owns)
    if (first < 0) { return null }
    const j = results.findIndex((_, k) => k > first && leaving(ts[Number(k)][0]))
    return j < 0 ? null : [first, j]
}

/**
 * Where a part of a sequence may leave it, by a `br` out of the term that
 * the sequence makes, after a part before it gave an owned value that the
 * term has not taken over yet, which the `br` would leave behind: the
 * owned part's index and the leaving one's. `null` where no part does so.
 * `results` are the values of the parts that the sequence reached.
 *
 * @type {(env: _Env, ts: readonly (readonly [Typed, _Mode])[], results: readonly _Value[]) => readonly [number, number] | null}
 */
const stranded = (env, ts, results) => strandedBy(ts, results, x => waysOf(env, x).labels.size > 0)

/** A scope with one more label, or with a new meaning for one in it. @type {(env: _Env, name: string, l: _Label) => _Env} */
const labelled = (env, name, l) => ({ ...env, labels: setReplace(name)(l)(env.labels) })

/** Some owned locals, then those that a local is or that its fields are, each added once. @type {(env: _Env, found: List<string>, name: string) => List<string>} */
const ownedAfter = (env, found, name) => {
    const l = assertNotNullish(at(name)(env.locals))
    return l[0] === 'own' ? concat(found)([name]) : l[0] === 'parts' ? l[1].reduce((r, k) => ownedAfter(env, r, partOf(name, k)), found) : found
}

/** The owned locals that a local is, or that its fields are. @type {(env: _Env, name: string) => readonly string[]} */
const ownedUnder = (env, name) => toArray(ownedAfter(env, [], name))

/**
 * The value of a local that a context takes over whole, every owned field
 * of it alive: owned where it is owned, and field by field for a product
 * local.
 *
 * @type {(env: _Env, alive: Row, name: string) => Result<_Value, string>}
 */
const movedOf = (env, alive, name) => {
    const l = assertNotNullish(at(name)(env.locals))
    if (l[0] === 'own') { return ok(owned) }
    if (l[0] === 'plain') { return ok(plain) }
    if (l[0] === 'borrow') {
        const gone = list(l[1]).find(x => !holding(alive, x))
        return gone !== undefined ? no(env, `${name} is used after ${gone}, which it borrows, was consumed`) : ok(['borrowed', l[1]])
    }
    const fields = okList(l[1].map(k => movedOf(env, alive, partOf(name, k))))
    return fields[0] === 'error' ? fields : ok(['product', l[1].map((k, j) => /** @type {const} */ ([k, fields[1][Number(j)]]))])
}

/**
 * A `get`: an owned local, which a context that takes its value over moves
 * and any other borrows, a borrow, while what it leans on is alive, or a
 * local of no sealed value.
 *
 * @type {(env: _Env, alive: Row, name: string, mode: _Mode) => Result<_Out, string>}
 */
const getTerm = (env, alive, name, mode) => {
    const local = assertNotNullish(at(name)(env.locals))
    if (local[0] === 'plain') { return ok(out(alive, plain, null)) }
    if (local[0] === 'parts') {
        // a product local that is taken over with every owned field alive: moved whole, each field found by its name
        if (mode === 'take') {
            const fields = ownedUnder(env, name)
            if (fields.every(y => holding(alive, y))) {
                const v = movedOf(env, alive, name)
                return v[0] === 'error' ? v : ok(out(fields.reduce(take, alive), v[1], null))
            }
        }
        // a product local: each field, as its local is
        /** @type {Row} */
        let now = alive
        /** @type {List<readonly [string, _Value]>} */
        let fields = null
        for (const key of local[1]) {
            const r = getTerm(env, now, partOf(name, key), mode)
            if (r[0] === 'error') { return r }
            now = assertNotNullish(r[1].next)
            fields = concat(fields)([[key, r[1].value]])
        }
        return ok(out(now, ['product', toArray(fields)], null))
    }
    if (local[0] === 'borrow') {
        const gone = list(local[1]).find(x => !holding(alive, x))
        return gone !== undefined ? no(env, `${name} is used after ${gone}, which it borrows, was consumed`) : ok(out(alive, ['borrowed', local[1]], null))
    }
    return !holding(alive, name) ? no(env, `${name} is used after it was consumed`)
        : mode === 'take' ? ok(out(take(alive, name), owned, null))
        : ok(out(alive, ['borrowed', of([name])], null))
}

/**
 * The end of a call that answers `never`, as a throw does: it leaves the
 * function, so every owned local alive after its arguments is consumed
 * before it, but what the call borrows, as the lifetime pass drops them.
 * A `trap` abandons everything instead.
 *
 * @type {(env: _Env, full: string, after: Row, results: readonly _Value[], exits: _Exits) => Result<_Out, string>}
 */
const leaving = (env, full, after, results, exits) => {
    if (after.size === 0) { return ok(out(null, plain, exits)) }
    const roots = rootsOfAll(results)
    const left = inOrder(after).filter(x => !has(roots, x))
    return left.length > 0 ? no(env, `${full} answers never, and ${are(left)} left over`) : ok(out(null, plain, exits))
}

/**
 * A call: each argument as its parameter takes it, an `own` one taken over
 * and owned, and any other borrowed, in their order; then no borrowed
 * argument may lean on a local that an argument consumed. Its value is
 * owned where its result holds a counted value, and nothing that only
 * borrows may take it, or, where the function `lends`, a borrow of what its
 * borrowed arguments lean on.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, type: Type, mode: _Mode, module: string, name: string, args: readonly Typed[]) => Result<_Out, string>}
 */
const callTerm = (walk, env, alive, type, mode, module, name, args) => {
    const { params, lends } = module === 'self' ? assertNotNullish(at(name)(env.functions))
        : assertNotNullish(assertNotNullish(at(module)(env.imports)).functions.find(([k]) => k === name))[1]
    const full = module === 'self' ? name : `${module}.${name}`
    /** @type {readonly (readonly [Typed, _Mode])[]} */
    const items = args.map((x, k) => [x, isOwn(params[Number(k)]) ? 'take' : 'read'])
    const r = sequence(walk, env, alive, items)
    if (r[0] === 'error') { return r }
    const { owned: after, results, exits } = r[1]
    const strand = stranded(env, items, results)
    if (strand !== null) {
        return no(env, `${full}: the argument of ${params[Number(strand[1])][0]} may leave before the call takes that of ${params[Number(strand[0])][0]} over: bind it first`)
    }
    if (after === null) { return ok(out(null, plain, exits)) }
    const lent = results.findIndex((v, k) => isOwn(params[Number(k)]) && v[0] === 'borrowed')
    if (lent >= 0) {
        const [, arg] = args[Number(lent)]
        const param = params[Number(lent)][0]
        return no(env, arg[0] === 'get' ? `${full}'s ${param}: ${arg[1]} is borrowed` : `${full}'s ${param} is own, and its argument is borrowed`)
    }
    const gone = goneOf(results, after)
    return gone !== undefined ? no(env, `${full} borrows ${gone}, which an argument of the call consumes`)
        : equal(type, never) ? leaving(env, full, after, results, exits)
        : !holds(env.imports)(type) ? ok(out(after, plain, exits))
        : lends === true ? ok(out(after, ['borrowed', rootsOfAll(results)], exits))
        : mode === 'read' ? no(env, `${full} answers an owned value that nothing takes over: bind it first`)
        : ok(out(after, owned, exits))
}

/**
 * A `call_ref`: the code value borrowed, then each argument as its code
 * parameter takes it, an `own` one taken over and owned, and any other
 * borrowed, in their order — the same ownership rules as a direct call.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, type: Type, mode: _Mode, callee: Typed, args: readonly Typed[]) => Result<_Out, string>}
 */
const callRefTerm = (walk, env, alive, type, mode, callee, args) => {
    const of = callee[0]
    assert(of[0] === 'code', of)
    const params = of[1]
    /** @type {readonly (readonly [Typed, _Mode])[]} */
    const items = [[callee, 'read'], ...args.map((x, k) => /** @type {const} */ ([x, params[Number(k)][0] === 'own' ? 'take' : 'read']))]
    const r = sequence(walk, env, alive, items)
    if (r[0] === 'error') { return r }
    const { owned: after, results, exits } = r[1]
    const argItems = items.slice(1)
    const argResults = results.slice(1)
    const strand = stranded(env, argItems, argResults)
    if (strand !== null) {
        return no(env, `call_ref: the argument of parameter ${strand[1]} may leave before the call takes that of parameter ${strand[0]} over: bind it first`)
    }
    if (after === null) { return ok(out(null, plain, exits)) }
    const lent = argResults.findIndex((v, k) => params[Number(k)][0] === 'own' && v[0] === 'borrowed')
    if (lent >= 0) {
        const [, arg] = args[Number(lent)]
        return no(env, arg[0] === 'get' ? `call_ref's own: ${arg[1]} is borrowed` : `call_ref's own is own, and its argument is borrowed`)
    }
    const gone = goneOf(results, after)
    return gone !== undefined ? no(env, `call_ref borrows ${gone}, which an argument of the call consumes`)
        : equal(type, never) ? leaving(env, 'call_ref', after, results, exits)
        : !holds(env.imports)(type) ? ok(out(after, plain, exits))
        : mode === 'read' ? no(env, `call_ref answers an owned value that nothing takes over: bind it first`)
        : ok(out(after, owned, exits))
}

/**
 * A product: its fields in their order, each as the product's context
 * takes it, so a product that a context takes over owns each field that it
 * takes over, and a product that is borrowed borrows them. It leans on what
 * its borrowed fields lean on, which no field may consume.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, mode: _Mode, fields: readonly (readonly [string, Typed])[]) => Result<_Out, string>}
 */
const makeTerm = (walk, env, alive, mode, fields) => {
    /** @type {readonly (readonly [Typed, _Mode])[]} */
    const items = fields.map(([, x]) => [x, mode])
    const r = sequence(walk, env, alive, items)
    if (r[0] === 'error') { return r }
    const { owned: after, results, exits } = r[1]
    const strand = strandedBy(items, results, x => {
        const ways = waysOf(env, x)
        return ways.labels.size > 0 || ways.throws
    })
    if (strand !== null) {
        return no(env, `a product: the field ${fields[Number(strand[1])][0]} may leave before the product takes the field ${fields[Number(strand[0])][0]} over: bind it first`)
    }
    if (after === null) { return ok(out(null, plain, exits)) }
    const gone = goneOf(results, after)
    return gone !== undefined ? no(env, `a product borrows ${gone}, which one of its fields consumes`)
        : ok(out(after, ['product', fields.map(([k], j) => /** @type {const} */ ([k, results[Number(j)]]))], exits))
}

/**
 * A `let`: its value taken over by the name, which owns it where it is
 * owned and borrows it where it is a borrow, then the body, by the end of
 * which an owned name is consumed.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, mode: _Mode, name: string, e: Typed, body: Typed) => Result<_Out, string>}
 */
const letTerm = (walk, env, alive, mode, name, e, body) => {
    const v = walk(env, alive, e, 'take')
    if (v[0] === 'error') { return v }
    const { next, value, exits } = v[1]
    if (next === null) { return ok(out(null, plain, exits)) }
    if (!isLocalName(name)) { return no(env, notLocal(name)) }
    const locals = bindingsOf(name, value)
    const mine = ownedOf(locals)
    const b = walk({ ...env, locals: locals.reduce((ls, [k, l]) => setReplace(k)(l)(ls), env.locals) }, mine.reduce(put, next), body, mode)
    if (b[0] === 'error') { return b }
    const after = b[1].next
    const left = after === null ? nothing : mine.filter(x => holding(after, x))
    return left.length > 0 ? no(env, `${are(left)} left over`)
        : ok(out(after, b[1].value, bothExits(exits, b[1].exits)))
}

/**
 * A `match`: its operand borrowed, and its arms, each from what the operand
 * leaves, its name a borrow of the operand. The arms that complete agree.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, mode: _Mode, operand: Typed, arms: readonly TypedArm[]) => Result<_Out, string>}
 */
const matchTerm = (walk, env, alive, mode, operand, arms) => {
    const o = walk(env, alive, operand, 'read')
    if (o[0] === 'error') { return o }
    const { next, value, exits } = o[1]
    if (next === null) { return ok(out(null, plain, exits)) }
    const odd = arms.flatMap(([, binder]) => binder === null ? [] : [binder]).find(x => !isLocalName(x))
    if (odd !== undefined) { return no(env, notLocal(odd)) }
    const lent = localOf(value)
    const [of] = operand
    /** An arm's name borrows the operand, or is plain where the arm narrows it to copy variants. @type {(variants: readonly string[]) => _Local} */
    const named = variants => of[0] === 'sealed' && !holds(env.imports)(['sealed', of[1], of[2], variants]) ? ['plain'] : lent
    const bodies = okList(arms.map(([variants, binder, body]) => walk(binder === null ? env : { ...env, locals: setReplace(binder)(named(variants))(env.locals) }, next, body, mode)))
    if (bodies[0] === 'error') { return bodies }
    const j = join(bodies[1].flatMap(x => x.next === null ? [] : [/** @type {const} */ ([x.next, x.value])]))
    const all = bodies[1].reduce((r, x) => bothExits(r, x.exits), exits)
    return j[0] === 'error' ? no(env, j[1][0] === 'owning' ? 'one arm of a match owns its value and another borrows it' : `${j[1][1]} is consumed on one arm of a match and not on another`)
        : j[1] === null ? ok(out(null, plain, all))
        : ok(out(j[1][0], j[1][1], all))
}

/**
 * A `block`: its body, whose end and whose exits to the block agree. The
 * exits to blocks around it go on.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, mode: _Mode, label: string, body: Typed) => Result<_Out, string>}
 */
const blockTerm = (walk, env, alive, mode, label, body) => {
    const b = walk(labelled(env, label, ['block', alive, mode]), alive, body, mode)
    if (b[0] === 'error') { return b }
    const { next, value, exits } = b[1]
    const [mine, others] = exitsTo(exits, label)
    /** @type {readonly _End[]} */
    const ends = [...(next === null ? [] : [/** @type {const} */ ([next, value])]), ...mine]
    const j = join(ends)
    return j[0] === 'error' ? no(env, j[1][0] === 'owning' ? `one exit of block ${label} owns its value and another borrows it` : `${j[1][1]} is consumed on one exit of block ${label} and not on another`)
        : j[1] === null ? ok(out(null, plain, others))
        : ok(out(j[1][0], j[1][1], others))
}

/**
 * A `loop`: the first values, each owned or borrowed as its parameter will
 * be, and none consumed by another's; then the body, by whose end the owned
 * parameters are consumed.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, mode: _Mode, label: string, params: readonly LoopParamOf<Typed>[], body: Typed) => Result<_Out, string>}
 */
const loopTerm = (walk, env, alive, mode, label, params, body) => {
    const odd = params.find(([k]) => !isLocalName(k))
    if (odd !== undefined) { return no(env, notLocal(odd[0])) }
    const nested = params.find(([, x]) => x[0] === 'product' && holds(env.imports)(x))
    if (nested !== undefined) { return no(env, `${nested[0]} of loop ${label} is a product that holds a sealed value: not in this slice`) }
    /** @type {readonly (readonly [Typed, _Mode])[]} */
    const items = params.map(([, , first]) => [first, 'take'])
    const firsts = sequence(walk, env, alive, items)
    if (firsts[0] === 'error') { return firsts }
    const { owned: start, results, exits } = firsts[1]
    const strand = stranded(env, items, results)
    if (strand !== null) {
        return no(env, `the first ${params[Number(strand[1])][0]} of loop ${label} may leave before the loop takes the first ${params[Number(strand[0])][0]} over: bind it first`)
    }
    if (start === null) { return ok(out(null, plain, exits)) }
    const gone = goneOf(results, start)
    if (gone !== undefined) { return no(env, `a parameter of loop ${label} borrows ${gone}, which another's first value consumes`) }
    /** @type {readonly (readonly [string, _Local])[]} */
    const locals = params.map(([k, x], j) => {
        const v = results[Number(j)]
        // a copy first value of a counted parameter is owned by no one, so the loop may own it, and drop it as it would any
        return [k, v[0] === 'plain' && holds(env.imports)(x) ? ['own'] : localOf(v)]
    })
    const mine = locals.flatMap(([k, l]) => l[0] === 'own' ? [k] : [])
    const inner = labelled({ ...env, locals: locals.reduce((ls, [k, l]) => setReplace(k)(l)(ls), env.locals) }, label, ['loop', start, locals])
    const b = walk(inner, mine.reduce(put, start), body, mode)
    if (b[0] === 'error') { return b }
    const left = b[1].next === null ? [] : newSince(b[1].next, start)
    return left.length > 0 ? no(env, `${are(left)} left over`) : ok(out(b[1].next, b[1].value, bothExits(exits, b[1].exits)))
}

/**
 * A `br` that repeats a loop: the next values, in the order of the
 * parameters, each owned for an owned parameter and, for a borrowed one, a
 * borrow that leans on no more than the parameter does. What the iteration
 * owns is consumed by then, and what was alive before the loop is alive.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, label: string, start: Row, params: readonly (readonly [string, _Local])[], e: Typed) => Result<_Out, string>}
 */
const repeat = (walk, env, alive, label, start, params, e) => {
    const [, make] = e
    // the checker writes a repeat as a `make` of the loop's parameters
    assert(make[0] === 'make')
    const [, fields] = make
    /** @type {readonly (readonly [Typed, _Mode])[]} */
    const items = fields.map(([, x], k) => [x, params[Number(k)][1][0] === 'own' ? 'take' : 'read'])
    const r = sequence(walk, env, alive, items)
    if (r[0] === 'error') { return r }
    const { owned: after, results, exits } = r[1]
    const strand = stranded(env, items, results)
    if (strand !== null) {
        return no(env, `the next ${params[Number(strand[1])][0]} of loop ${label} may leave before the loop takes the next ${params[Number(strand[0])][0]} over: bind it first`)
    }
    if (after === null) { return ok(out(null, plain, exits)) }
    const lent = results.findIndex((v, k) => params[Number(k)][1][0] === 'own' && v[0] === 'borrowed')
    const wider = results.findIndex((v, k) => {
        const leant = leansOn(params[Number(k)][1])
        return list(rootsOf(v)).some(x => !has(leant, x))
    })
    const left = newSince(after, start)
    // with nothing new alive, what is alive is of what was alive where the loop began: fewer means that one was consumed
    const gone = left.length > 0 || after.size === start.size ? undefined : inOrder(start).find(x => !holding(after, x))
    return lent >= 0 ? no(env, `${params[Number(lent)][0]} of loop ${label} is owned, and its next value is borrowed`)
        : wider >= 0 ? no(env, `the next ${params[Number(wider)][0]} of loop ${label} borrows more than its first value`)
        : left.length > 0 ? no(env, `${are(left)} left over`)
        : gone !== undefined ? no(env, `loop ${label} repeats after ${gone} was consumed`)
        : ok(out(null, plain, exits))
}

/**
 * The end of a function, at the end of its body or at a `br` to `return`,
 * or of a constant's term: nothing it owns is left, and it owns its value
 * where its result holds a counted value, since the caller, or the
 * constant, owns it then, or borrows it where the function `lends`, from
 * what its borrowed arguments lean on, so that its caller does not drop
 * it. `lent` says why a borrowed value may not end it.
 *
 * @type {(env: _Env, alive: Row, value: _Value, lent?: string) => Result<null, string>}
 */
const end = (env, alive, value, lent = 'the result is borrowed, and its caller would own it') =>
    alive.size > 0 ? no(env, `${are(inOrder(alive))} left over`)
    : env.lends ? (value[0] === 'owned' ? no(env, 'the result is owned, and the function lends it: its caller would never drop it') : ok(null))
    : holds(env.imports)(env.result) && value[0] === 'borrowed' ? no(env, lent)
    : ok(null)

/**
 * A `br`: to `return`, the end of the function; to a block, an exit, which
 * consumes what the regions it leaves own; to a loop, a repeat.
 *
 * @type {(walk: _Walk, env: _Env, alive: Row, label: string, e: Typed) => Result<_Out, string>}
 */
const brTerm = (walk, env, alive, label, e) => {
    const target = assertNotNullish(at(label)(env.labels))
    if (target[0] === 'loop') { return repeat(walk, env, alive, label, target[1], target[2], e) }
    const r = walk(env, alive, e, target[0] === 'block' ? target[2] : 'take')
    if (r[0] === 'error') { return r }
    const { next, value, exits } = r[1]
    if (next === null) { return ok(out(null, plain, exits)) }
    if (target[0] === 'return') {
        const done = end(env, next, value)
        return done[0] === 'error' ? done : ok(out(null, plain, exits))
    }
    const left = newSince(next, target[1])
    return left.length > 0 ? no(env, `${are(left)} left over`) : ok(out(null, plain, bothExits(exits, oneExit(label, [next, value]))))
}

/** @type {_Walk} */
const walk = (env, alive, [type, t], mode) => {
    switch (t[0]) {
        case 'get': { return getTerm(env, alive, t[1], mode) }
        case 'let': { return letTerm(walk, env, alive, mode, t[1], t[2], t[3]) }
        case 'op': {
            // `release` takes its operand over, as an `own` parameter does, and gives plain bits.
            if (t[1] === 'release') {
                const [x] = t[2]
                const r = walk(env, alive, x, 'take')
                if (r[0] === 'error') { return r }
                return r[1].value[0] === 'borrowed' ? no(env, x[1][0] === 'get' ? `release: ${x[1][1]} is borrowed` : `release's operand is borrowed`)
                    : ok(out(r[1].next, plain, r[1].exits))
            }
            const r = sequence(walk, env, alive, t[2].map(x => [x, 'read']))
            if (r[0] === 'error') { return r }
            // `seal` makes a value of the type that it names, which its context owns, as a call's result is
            if (r[1].owned === null || !holds(env.imports)(type)) { return ok(out(r[1].owned, plain, r[1].exits)) }
            // but a slot function's lend seals the word that a slot holds, which the slot keeps owning (an op that holds a counted value is a seal)
            if (env.slot === 'lend' && isSlotRead(t[2][0])) { return ok(out(r[1].owned, rootless, r[1].exits)) }
            // and an address-free pack holds no block, so nobody owns it
            if (stringPack(t[2][0]) || shortBigintPack(t[2][0])) { return ok(out(r[1].owned, plain, r[1].exits)) }
            return mode === 'read' ? no(env, `${t[1]} answers an owned value that nothing takes over: bind it first`) : ok(out(r[1].owned, owned, r[1].exits))
        }
        case 'call': { return callTerm(walk, env, alive, type, mode, t[1], t[2], t[3]) }
        case 'call_ref': { return callRefTerm(walk, env, alive, type, mode, t[1], t[2]) }
        case 'make': { return makeTerm(walk, env, alive, mode, t[1]) }
        case 'field': {
            // a field of a product local is a local of its own
            const part = nameOf(env, [type, t])
            if (part !== null) { return getTerm(env, alive, part, mode) }
            const r = walk(env, alive, t[1], 'read')
            if (r[0] === 'error') { return r }
            const v = r[1].value
            return ok(out(r[1].next, !holds(env.imports)(type) ? plain : v[0] === 'product' ? assertNotNullish(v[1].find(([k]) => k === t[2]))[1] : v, r[1].exits))
        }
        case 'variant': {
            const r = walk(env, alive, t[3], 'read')
            return r[0] === 'error' ? r : ok(out(r[1].next, plain, r[1].exits))
        }
        case 'match': { return matchTerm(walk, env, alive, mode, t[1], t[2]) }
        case 'block': { return blockTerm(walk, env, alive, mode, t[1], t[3]) }
        case 'loop': { return loopTerm(walk, env, alive, mode, t[1], t[2], t[3]) }
        case 'br': { return brTerm(walk, env, alive, t[1], t[2]) }
        case 'trap': { return ok(out(null, plain, null)) }
        // A literal and a constant are borrows that lean on nothing, since nothing drops them.
        default: { return ok(out(alive, holds(env.imports)(type) ? rootless : plain, null)) }
    }
}

/** The label of a function's end. @type {_Label} */
const returns = ['return']

/**
 * A function: its body, from its `own` parameters, taken over by the
 * function's end.
 *
 * @type {(functions: OrderedMap<Signature>, imports: OrderedMap<Interface>) => (entry: readonly [string, FunctionOf<Typed>]) => Result<null, string>}
 */
const checkFn = (functions, imports) => ([name, { params, result, body, slot, lends }]) => {
    /** @type {readonly (readonly [string, _Local])[]} */
    const locals = params.map(p => [p[0], !holds(imports)(p[1]) ? ['plain'] : isOwn(p) ? ['own'] : ['borrow', none]])
    /** @type {_Env} */
    const env = { name, result, functions, imports, locals: fromEntries(locals), labels: setReplace('return')(returns)(empty), slot: slot ?? null, lends: lends === true, ways: waysIn(noRefs, body)[1] }
    const odd = params.find(([k]) => !isLocalName(k))
    if (odd !== undefined) { return no(env, notLocal(odd[0])) }
    const r = walk(env, rowOf(locals.flatMap(([k, l]) => l[0] === 'own' ? [k] : [])), body, 'take')
    return r[0] === 'error' ? r : r[1].next === null ? ok(null) : end(env, r[1].next, r[1].value)
}

/**
 * A constant: its term, from no owned local, which gives the constant an
 * owned value where its type holds a sealed one.
 *
 * @type {(functions: OrderedMap<Signature>, imports: OrderedMap<Interface>) => (entry: readonly [string, ConstantOf<Typed>]) => Result<null, string>}
 */
const checkConstant = (functions, imports) => ([name, { type, value }]) => {
    /** @type {_Env} */
    const env = { name, result: type, functions, imports, locals: empty, labels: empty, slot: null, lends: false, ways: waysIn(noRefs, value)[1] }
    const r = walk(env, noRow, value, 'take')
    return r[0] === 'error' ? r : end(env, assertNotNullish(r[1].next), r[1].value, 'the value is borrowed, and the constant would own it')
}

/**
 * A typed module's owned stage, checked, in parts, a run of functions each:
 * `null` where each of its constants and its functions consumes each owned
 * value once on every path, or why one does not.
 *
 * @type {(m: Checked) => Split<Result<null, string>>}
 */
export const checkOwnedSplit = m => {
    const functions = fromEntries(m.functions)
    const imports = fromEntries(interfacesOf(m))
    const constants = m.constants.map(checkConstant(functions, imports))
    return splitMap(checkFn(functions, imports), m.functions, answers => {
        const failed = [...constants, ...answers].find(r => r[0] === 'error')
        return done(failed === undefined ? ok(null) : failed)
    })
}
