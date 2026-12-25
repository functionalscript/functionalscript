/**
 * The object and array literals of the [lowering](../module.f.js): what
 * Containers builds of them, or the record that a literal is where one of
 * its values is no value of `any`.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Entry, Item, Value } from '../../../js/ast/types.ts'
 * @import { Term, Type } from '../../types.ts'
 * @import { _LoweredTerm, _LowerValue, _Scope } from '../types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { error, ok, okList } from '../../../types/result/module.f.js'
import { typeOf } from '../../check/module.f.js'
import { array, object, string } from '../../l0/module.f.js'
import { field, get, lit, make, n } from '../../module.f.js'
import { asAny, isAny } from '../numbers/module.f.js'
import { identity } from '../../../types/function/module.f.js'
import { fromValues, values as setValues } from '../../../types/set/module.f.js'
import { arrayBuilderOf, arrayBuilt, objectBuilderOf } from '../spread/module.f.js'
import { bindTerm, isPure, isSpread, knowing, linking, lowerThen, mapTyped, okTyped, pastOf, refuse, settled, settledDeep, settledParts, values, withPast, withoutType } from '../scope/module.f.js'
import { show } from '../../print/module.f.js'
import { anyOf, boxedParts, boxes, nameOf, objectOfRecord, spreadBy, spreadObject, spreadRecords } from '../flow/module.f.js'

/** The most items or properties that one term pushes, each push inside the next. */
export const inRow = /** @type {const} */ (128)

/** What one row of a level of {@link inRows} holds, where the level below it holds `size`. @type {(size: number, all: number) => number} */
const sizeOf = (size, all) => size * inRow >= all ? size : sizeOf(size * inRow, all)

/**
 * A builder with what `row` pushes for each place from 0 up to `count`:
 * at most {@link inRow} of them in one term, and past it a `let` for each
 * row, whose value is the builder so far, and rows of rows the same way,
 * where a pass that walks the terms goes as deep as a row for each such
 * level and not as deep as the literal is long. A value that does
 * something is bound inside its row. `row` is given the builder, the
 * places that it pushes, `lo` up to `hi`, and what to make of the builder
 * then: `seal` of it in the last row, and itself in any other, with the
 * type of that, `sealed` or `building`.
 *
 * @type {(scope: _Scope, types: readonly [building: Type, sealed: Type], begun: Term, seal: (b: Term) => Term, count: number, row: (s: _Scope, b: Term, lo: number, hi: number, last: (b: Term) => Term, type: Type) => _LoweredTerm) => _LoweredTerm}
 */
export const inRows = (scope, [building, sealed], begun, seal, count, row) => {
    /** @type {(s: _Scope, b: Term, lo: number, hi: number) => _LoweredTerm} */
    const level = (s, b, lo, hi) => {
        if (hi - lo <= inRow) { return hi === count ? row(s, b, lo, hi, seal, sealed) : row(s, b, lo, hi, identity, building) }
        const size = sizeOf(inRow, hi - lo)
        /** @type {(t: _Scope, c: Term, at: number) => _LoweredTerm} */
        const from = (t, c, at) => {
            if (at + size >= hi) { return level(t, c, at, hi) }
            const x = level(t, c, at, at + size)
            return x[0] === 'error' ? x : bindTerm(t, x[1], (u, name) => from(u, get(name), at + size), building)
        }
        return from(s, b, lo)
    }
    return level(scope, begun, 0, count)
}

// records

/**
 * An object literal, as a product of its keys in their order: each entry a
 * key that is a name and its value. A record never leaves its function, so
 * nothing reads it as an object, and the checker refuses a name given
 * twice.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, entries: readonly Entry<Value>[]) => _LoweredTerm}
 */
const record = (lowerValue, scope, entries) => {
    const fields = okList(entries.map(e => {
        const k = nameOf(e)
        if (k === null) { return refuse(scope)('an entry of an object that is not a name and its value is not in this slice') }
        const x = withoutType(lowerValue(scope, /** @type {Value} */ (e[2])))
        return x[0] === 'error' ? x : ok(/** @type {const} */ ([k, x[1]]))
    }))
    return fields[0] === 'error' ? fields : ok(make(fields[1]))
}

// spread

/**
 * An array of parts, one or more of them spread, as a program builds one:
 * L1's `toIterable` of each spread, then the builder of each part, in
 * their order, an item by `push` and a spread by one `push_all`, labelled
 * `S` and the depth. The array, a call's arguments too, is the IR heap's
 * where the module imports `Arrays`, as every module lowered over a runtime
 * does (S2 of the post-step-7 plan).
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, items: readonly Item<Value>[], what: string) => _LoweredTerm}
 */
export const spreadArray = (lowerValue, scope, items, what) => settledParts(lowerValue, scope, items, spreadBy('toIterable'), (s, parts) => {
    const boxed = boxedParts(s, parts, what)
    return boxed[0] === 'error' ? boxed : okTyped(arrayBuilt(arrayBuilderOf(s.ir.imports), `S${s.depth}`, boxed[1]), array)
})

/** The types of a literal's values as `s` has them. @type {(s: _Scope, xs: readonly Term[]) => Result<readonly Type[], string>} */
const typesOf = (s, xs) => okList(xs.map(x => typeOf(s.ir)(x)))

/** Whether a literal is a record, by its values and their types, where `makes` says that one makes what it gives. @type {(xs: readonly Term[], types: readonly Type[], makes: (x: Term) => boolean) => boolean} */
const isRecord = (xs, types, makes) => {
    if (types.every(isAny)) { return false }
    // A record owns no value of `any`: where the literal makes one, such as an array, it is an object, of each other
    // value boxed as `any`, unless one of them is no float or boolean.
    const owns = types.some((t, i) => isAny(t) && makes(xs[Number(i)]))
    return !(owns && types.every((t, i) => boxes(t, xs[Number(i)])))
}

/** Why `objectOf` builds no object of a literal whose values it has bound: the text stays in it, which makes a record then. */
const asRecord = /** @type {const} */ ('an object literal that is a record')

/**
 * An object literal built by Containers: each name:value as a
 * `push_property` of a string literal and a value of `any`. Where a value
 * is not of `any`, the literal is a record instead. The choice is made
 * before any `let` binds a field: falling back to a record from inside
 * `settled` would re-lower fields under those binds and shadow their `#n`
 * names. A spread is refused here — see `objectLiteral`.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, entries: readonly Entry<Value>[]) => _LoweredTerm}
 */
const objectOf = (lowerValue, scope, entries) => {
    // Spread and a missing Containers import are refused or redirected in
    // `objectLiteral` before this runs; here every entry is a name:value.
    const no = refuse(scope)
    const parsed = okList(entries.map(e => {
        const k = nameOf(e)
        if (k === null) { return no('an entry of an object that is not a name and its value is not in this slice') }
        return ok(/** @type {const} */ ([k, /** @type {Value} */ (e[2])]))
    }))
    if (parsed[0] === 'error') { return parsed }
    const named = parsed[1]
    const vs = named.map(([, v]) => v)
    /** The literal as a record of its values' terms. @type {(xs: readonly Term[]) => _LoweredTerm} */
    const record = xs => ok(make(named.map(([k], i) => /** @type {const} */ ([k, xs[Number(i)]]))))
    // Bind each value that does something, at any depth of a record literal among them, before begin/push/seal, so
    // the builder stays linear between those calls. `seal` answers array|object; `begin_object` makes an object
    // alone, so narrow.
    const how = objectBuilderOf(scope.ir.imports)
    const begun = how.begin(n(BigInt(vs.length)))
    /** @type {(b: Term) => Term} */
    const sealed = b => how.seal(b, 'object')
    /** The properties from the place `lo` on, of the values `xs` of the types `types`, pushed to the builder `b`, and what `last` makes of it, of the type `type`; a value that no value of `any` boxes refuses it by `asRecord`. @type {(s: _Scope, xs: readonly Term[], types: readonly Type[], b: Term, lo: number, last: (b: Term) => Term, type: Type) => _LoweredTerm} */
    const pushed = (s, xs, types, b, lo, last, type) => {
        const boxed = okList(xs.map((x, i) => {
            const t = types[Number(i)]
            const y = asAny(t, x) ?? objectOfRecord(s, x, t)
            return y === null ? error(asRecord) : ok(y)
        }))
        return mapTyped(/** @type {(ys: readonly Term[]) => Term} */ (ys => last(ys.reduce((c, x, i) => how.put(c, lit(string, named[Number(lo + i)][0]), x), b))), type)(boxed)
    }
    // D1: a literal that must be an object is one, made where it stands, unless one of its values is one that no value
    // of `any` boxes.
    const d1 = linking(scope) && scope.represent?.(entries) === 'object'
    // Nearly every literal of a program is an object, and one that holds another would lower it twice, and that one
    // what it holds twice again, were its values lowered first to be told from a record's: they are told as they are
    // bound, and those of a record alone, where one of them does something, are lowered again, each where it stands.
    // A longer literal is built in rows, each of which binds its own values, so it is told first.
    if (linking(scope) && vs.length <= inRow) {
        const r = settled(lowerValue, scope, vs, (s, xs) => lowerThen(/** @type {(types: readonly Type[]) => _LoweredTerm} */ (types =>
            d1 || !isRecord(xs, types, x => x[0] === 'get' && !scope.ir.locals.some(([k]) => k === x[1])) ? pushed(s, xs, types, begun, 0, sealed, object)
                : s.ir === scope.ir ? record(xs) : error(asRecord)))(typesOf(s, xs)), settledDeep)
        if (r[0] === 'ok' || r[1] !== asRecord) { return r }
        const xs = values(lowerValue, knowing(scope, r), vs)
        return withPast(lowerThen(record)(xs), pastOf(xs))
    }
    const rows = () => inRows(scope, [how.type, object], begun, sealed, vs.length, (u, built, lo, hi, last, type) =>
        settled(lowerValue, u, vs.slice(lo, hi), (s, xs) => lowerThen(/** @type {(types: readonly Type[]) => _LoweredTerm} */ (types =>
            pushed(s, xs, types, built, lo, last, type)))(typesOf(s, xs)), settledDeep))
    if (d1) {
        const made = rows()
        if (made[0] === 'ok' || made[1] !== asRecord) { return made }
    }
    // Peek each field as a sibling term (same scope): decide record vs Containers
    // before `settled` binds any of them.
    const peeked = values(lowerValue, scope, vs)
    if (peeked[0] === 'error') { return peeked }
    const types = typesOf(scope, peeked[1])
    return types[0] === 'error' ? types : isRecord(peeked[1], types[1], x => !isPure(x)) ? record(peeked[1]) : rows()
}

/**
 * Whether an object literal whose every entry is a name and its value gives a name twice, `{ p: 1, p: 2 }`: its
 * names, as a set, are fewer than they are.
 *
 * @type {(entries: readonly Entry<Value>[]) => boolean}
 */
const namesTwice = entries => {
    const names = entries.map(e => assertNotNullish(nameOf(e)))
    return setValues(fromValues(names)).length !== names.length
}

/**
 * An object literal: a Containers object where every value is of `any` and
 * the runtime is present, otherwise a record. One that holds a spread is
 * `spreadObject`'s in a program, and refused elsewhere, unless each spread
 * copies fields known where it is lowered (`spreadRecords`).
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, entries: readonly Entry<Value>[]) => _LoweredTerm}
 */
export const objectLiteral = (lowerValue, scope, entries) => {
    if (entries.some(e => e[0] === '...')) {
        const plain = spreadRecords(lowerValue, scope, entries)
        if (plain !== null) { return objectLiteral(lowerValue, scope, plain) }
        return linking(scope) ? spreadObject(lowerValue, scope, entries) : refuse(scope)('a spread in an object literal is not in this slice')
    }
    // A computed key, or a name given twice, which a record cannot hold: a program builds the object, reading each key
    // before its value, and the last value of a name is its property's, at the place of its first.
    if (linking(scope) && (entries.some(e => nameOf(e) === null) || namesTwice(entries))) { return spreadObject(lowerValue, scope, entries) }
    if (!scope.ir.imports.some(([k]) => k === 'Containers')) { return record(lowerValue, scope, entries) }
    return objectOf(lowerValue, scope, entries)
}

/**
 * A field of a record: of a record that is made where it is read, whose
 * other fields do nothing, the field's own term, so that an inlined
 * function that takes a record reads what its call gives.
 *
 * @type {(x: Term, key: string) => Term}
 */
export const fieldOf = (x, key) => {
    const given = x[0] === 'make' && x[1].every(([k, t]) => k === key || isPure(t)) ? x[1].find(([k]) => k === key) : undefined
    return given === undefined ? field(x, key) : given[1]
}

// arrays

/**
 * An array literal, as Containers builds one: its items first, each lowered
 * where it stands as the arguments of a call are, so that each is a term
 * that does nothing, then `seal` of a `push` of each, in their order, onto
 * `begin_array` of their count. Nothing between `begin_array` and `seal`
 * traps or leaves, so the builder is never left behind. A literal longer
 * than {@link inRow} does so row by row ({@link inRows}): what an item of a
 * later row throws leaves the builder behind, as it leaves any value.
 * An item is a value of `any`, or a float or boolean boxed as one. A
 * spread is `spreadArray`'s in a program, and refused elsewhere.
 *
 * `build`, where given, builds something else of the boxed items, of the
 * type that comes with it.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, items: readonly Item<Value>[], build?: readonly [of: (xs: readonly Term[]) => Term, type: Type]) => _LoweredTerm}
 */
export const arrayOf = (lowerValue, scope, items, build) => {
    const no = refuse(scope)
    if (!scope.ir.imports.some(([k]) => k === 'Containers')) { return no('an array is a value that Containers builds, which a module lowered without the runtime does not import') }
    const vs = items.flatMap(item => isSpread(item) ? [] : [item])
    if (vs.length !== items.length) {
        return linking(scope) ? spreadArray(lowerValue, scope, items, 'an item of an array') : no('a spread in an array literal is not in this slice')
    }
    /** The items as values of `any`, or why one is none; `lo` is the place of the first. @type {(s: _Scope, xs: readonly Term[], lo: number) => Result<readonly Term[], string>} */
    const boxedIn = (s, xs, lo) => {
        // Each item is a term that does nothing, but a pure one, such as a read
        // of a field a record has not, may still not type-check.
        const typed = okList(xs.map(x => typeOf(s.ir)(x)))
        return typed[0] === 'error' ? typed : okList(typed[1].map((t, i) => {
            const y = anyOf(s, t, xs[Number(i)])
            return y === null ? no(`an item of an array is a value of any, and item ${lo + i} is ${show(t)}`) : ok(y)
        }))
    }
    if (build !== undefined) {
        const [of, type] = build
        return settled(lowerValue, scope, vs, (s, xs) => mapTyped(of, type)(boxedIn(s, xs, 0)))
    }
    const how = arrayBuilderOf(scope.ir.imports)
    return inRows(scope, [how.type, array], how.begin(n(BigInt(vs.length))), b => how.seal(b, 'array'), vs.length, (u, built, lo, hi, last, type) =>
        settled(lowerValue, u, vs.slice(lo, hi), (s, xs) => mapTyped(/** @type {(ys: readonly Term[]) => Term} */ (ys => last(ys.reduce((b, x) => how.put(b, x), built))), type)(boxedIn(s, xs, lo))))
}
