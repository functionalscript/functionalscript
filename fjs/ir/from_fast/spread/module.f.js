/**
 * The terms that build an array or an object of parts, one or more of them
 * spread, as a program builds one: a builder, Containers' or for an array
 * the IR heap's where the module imports `Arrays`, begun with the count
 * of all items, each part pushed in its order, an item that stands alone by
 * one push and a spread array or object item by item or in one call, then
 * the builder sealed. [The lowering](../module.f.js) settles the parts and
 * boxes them first; these only arrange the calls.
 *
 * @module
 *
 * @import { Interface, Term, Type } from '../../types.ts'
 */

import { array, builder, object, string } from '../../l0/module.f.js'
import { add, call, cast, exact, f64, f64c, float, get, if_, let_, lit, loop, lt, next, u } from '../../module.f.js'

/**
 * A part of an array or an object: whether it is spread, and its term, a
 * value of `any` for one that stands alone and the array or object of the
 * spread for one that is.
 *
 * @typedef {readonly [many: boolean, x: Term]} Part
 */

/** The length of a spread array or object, as a float. @type {(x: Term) => Term} */
const spreadLength = x => float(call('Containers', 'length', [x]))

/**
 * A spread object pushed property by property to NaNVM's builder `b`: a
 * loop, labelled `at`.
 *
 * @type {(b: Term, x: Term, at: string) => Term}
 */
const propertyByProperty = (b, x, at) => {
    const [lb, li, pushed] = ['b', 'i', 'pushed'].map(k => `${at}.${k}`)
    return loop(
        at,
        [[lb, builder, b], [li, f64, lit(f64c, 0)]],
        if_(
            lt(get(li), spreadLength(x)),
            exact(u(31), get(li), `${at}.k`, k => let_(pushed, call('Containers', 'push_property', [get(lb), call('Containers', 'key', [x, k]), call('Containers', 'item', [x, k])]), next(at, [[lb, get(pushed)], [li, add(get(li), lit(f64c, 1))]]))),
            get(lb),
        ),
    )
}

/**
 * An array or an object built of parts: `begin` of the count of their
 * items, the items that stand alone and the length of each spread array or
 * object, which must be an index, then each part in its order, an item by
 * `one` and a spread by `many`, given the label `label.j` for the part's
 * place, then `seal` of the builder.
 *
 * @type {(label: string, parts: readonly Part[], begin: (k: Term) => Term, one: (b: Term, x: Term, j: number) => Term, many: (b: Term, x: Term, at: string) => Term, seal: (b: Term) => Term) => Term}
 */
const builtOf = (label, parts, begin, one, many, seal) => {
    const total = parts.reduce((t, [spread, x]) => spread ? add(t, spreadLength(x)) : t, lit(f64c, parts.filter(([spread]) => !spread).length))
    /** @type {(j: number, b: Term) => Term} */
    const from = (j, b) => {
        if (j === parts.length) { return seal(b) }
        const [spread, x] = parts[Number(j)]
        const name = `${label}.b${j}`
        return let_(name, spread ? many(b, x, `${label}.${j}`) : one(b, x, j), from(j + 1, get(name)))
    }
    return exact(u(31), total, `${label}.n`, k => from(0, begin(k)))
}

/**
 * How a module builds an array: the type of its builder, `begin` of a
 * count, `put` of an item, `putAll` of an array's items, and `seal` of the
 * builder, given a label for a narrowing. `put` and `putAll` are
 * `push` and `push_all`, or `array_push` and `array_append`. `sealIn`
 * seals and binds the array to `label` for `then`, which reads it, with
 * no copy of the array.
 *
 * @typedef {{
 *     readonly type: Type
 *     readonly begin: (k: Term) => Term
 *     readonly put: (b: Term, x: Term) => Term
 *     readonly putAll: (b: Term, a: Term) => Term
 *     readonly seal: (b: Term, label: string) => Term
 *     readonly sealIn: (b: Term, label: string, then: (a: Term) => Term) => Term
 * }} ArrayBuilder
 */

/**
 * NaNVM's arrays, through L0's Containers' builder, which is linear: a
 * call's arguments, which `Functions.call` takes as NaNVM's (containers.md,
 * choice 3), and a program's own arrays without `Arrays`.
 *
 * @type {ArrayBuilder}
 */
export const nanvmArrays = {
    type: builder,
    begin: k => call('Containers', 'begin_array', [k]),
    put: (b, x) => call('Containers', 'push', [b, x]),
    putAll: (b, a) => call('Containers', 'push_all', [b, a]),
    // `seal` answers array|object; `begin_array` makes an array alone, so narrow.
    seal: (b, label) => cast(array, call('Containers', 'seal', [b]), label, a => a),
    sealIn: (b, label, then) => cast(array, call('Containers', 'seal', [b]), label, then),
}

/**
 * Arrays of the IR heap, through `Arrays`, whose builder is the array's
 * own owned box, threaded through each push
 * ([containers.md](../../../../doc/sasha-gil/ir/containers.md), choice 7).
 *
 * @type {ArrayBuilder}
 */
const irArrays = {
    type: array,
    begin: k => call('Arrays', 'array_begin', [k]),
    put: (b, x) => call('Arrays', 'array_push', [b, x]),
    putAll: (b, a) => call('Arrays', 'array_append', [b, a]),
    seal: b => call('Arrays', 'array_seal', [b]),
    sealIn: (b, label, then) => let_(label, call('Arrays', 'array_seal', [b]), then(get(label))),
}

/**
 * How a module of `imports` builds an array: in the IR heap where it
 * imports `Arrays`, as every module lowered over a runtime does, and in
 * NaNVM's otherwise.
 *
 * @type {(imports: readonly (readonly [string, Interface])[]) => ArrayBuilder}
 */
export const arrayBuilderOf = imports => imports.some(([k]) => k === 'Arrays') ? irArrays : nanvmArrays

/**
 * An array of parts, labelled `label`, built as `how` says: an item by
 * `put` and a spread array by one `putAll`.
 *
 * @type {(how: ArrayBuilder, label: string, parts: readonly Part[]) => Term}
 */
export const arrayBuilt = (how, label, parts) => builtOf(label, parts, how.begin, how.put, how.putAll, b => how.seal(b, 'array'))

/**
 * How a module builds an object: the type of its builder, `begin` of a
 * count of properties, `put` of a key and its value, `putAll` of an
 * object's properties, given a label for a loop, and `seal` of the
 * builder, given a label for a narrowing. `put` is `push_property` or
 * `object_push`, and `putAll` a loop of the one or `object_append`; a
 * repeated key keeps its first place and its last value either way, at
 * `seal` or at the push.
 *
 * @typedef {{
 *     readonly type: Type
 *     readonly begin: (k: Term) => Term
 *     readonly put: (b: Term, key: Term, x: Term) => Term
 *     readonly putAll: (b: Term, x: Term, at: string) => Term
 *     readonly seal: (b: Term, label: string) => Term
 * }} ObjectBuilder
 */

/**
 * NaNVM's objects, through L0's Containers' builder, which is linear: a
 * program's own objects without `Arrays`.
 *
 * @type {ObjectBuilder}
 */
export const nanvmObjects = {
    type: builder,
    begin: k => call('Containers', 'begin_object', [k]),
    put: (b, key, x) => call('Containers', 'push_property', [b, key, x]),
    putAll: propertyByProperty,
    // `seal` answers array|object; `begin_object` makes an object alone, so narrow.
    seal: (b, label) => cast(object, call('Containers', 'seal', [b]), label, o => o),
}

/**
 * Objects of the IR heap, through `Arrays`, whose builder is the object's
 * own owned box, threaded through each push, as an array's is
 * ([containers.md](../../../../doc/sasha-gil/ir/containers.md), choice 7).
 *
 * @type {ObjectBuilder}
 */
const irObjects = {
    type: object,
    begin: k => call('Arrays', 'object_begin', [k]),
    put: (b, key, x) => call('Arrays', 'object_push', [b, key, x]),
    putAll: (b, x) => call('Arrays', 'object_append', [b, x]),
    seal: b => call('Arrays', 'object_seal', [b]),
}

/**
 * How a module of `imports` builds an object: in the IR heap where it
 * imports `Arrays`, as for an array, and in NaNVM's otherwise.
 *
 * @type {(imports: readonly (readonly [string, Interface])[]) => ObjectBuilder}
 */
export const objectBuilderOf = imports => imports.some(([k]) => k === 'Arrays') ? irObjects : nanvmObjects

/**
 * An object of parts, labelled `label`, built as `how` says: a value that
 * stands alone by `put`, as the property that `names` names at its place,
 * and a spread object by one `putAll`. A repeated key keeps its first
 * place and its last value. A name is a string literal, or
 * the term of a computed key, bound where it was read.
 *
 * @type {(how: ObjectBuilder, label: string, parts: readonly Part[], names: readonly (string | Term)[]) => Term}
 */
export const objectBuilt = (how, label, parts, names) => builtOf(
    label,
    parts,
    how.begin,
    (b, x, j) => {
        const k = names[Number(j)]
        return how.put(b, typeof k === 'string' ? lit(string, k) : k, x)
    },
    how.putAll,
    b => how.seal(b, 'object'),
)
