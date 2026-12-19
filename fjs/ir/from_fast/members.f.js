/**
 * Member functions of the FJS specification
 * ([spec/built-ins/member-functions](../../../spec/built-ins/member-functions/README.md))
 * that a program calls L1's body of, `l1.<name>Method(o, args)`: each over
 * any receiver and callback, an own member of an object that shadows the
 * built-in, a missing argument against an explicit `undefined`, and a throw
 * that ends the iteration. The [host proof](./proof.mjs) runs them as WASM
 * against the functions themselves.
 *
 * @module
 */

/** @type {(o: any, f: any) => unknown} */
export const map = (o, f) => o.map(f)

/** @type {(o: any, f: any) => unknown} */
export const flatMap = (o, f) => o.flatMap(f)

/** @type {(o: any, f: any) => unknown} */
export const some = (o, f) => o.some(f)

/** @type {(o: any, f: any) => unknown} */
export const find = (o, f) => o.find(f)

/** @type {(o: any, f: any) => unknown} */
export const findIndex = (o, f) => o.findIndex(f)

/** @type {(o: any, f: any) => unknown} */
export const findLast = (o, f) => o.findLast(f)

/** @type {(o: any, f: any) => unknown} */
export const findLastIndex = (o, f) => o.findLastIndex(f)

/** @type {(o: any, f: any) => unknown} */
export const reduce = (o, f) => o.reduce(f)

/** @type {(o: any, f: any, initial: any) => unknown} */
export const reduceFrom = (o, f, initial) => o.reduce(f, initial)

/** @type {(o: any, f: any) => unknown} */
export const reduceRight = (o, f) => o.reduceRight(f)

/** @type {(o: any, f: any, initial: any) => unknown} */
export const reduceRightFrom = (o, f, initial) => o.reduceRight(f, initial)

/** No items. @type {readonly unknown[]} */
const none = []

/** The callback's three arguments. @type {(a: unknown) => unknown} */
export const indexes = a => [a, 'b'].map((x, i, all) => [x, i, all.length])

/** One level of arrays spread, no deeper, and empty ones dropped. @type {(a: unknown) => unknown} */
export const levels = a => [a, [a, [a]], [], 'c'].flatMap(x => x)

/** Whether a value is a string: the searches' callback. @type {(x: unknown) => boolean} */
const isText = x => typeof x === 'string'

/** The callbacks of the searches, from the front and from the back, each called up to its hit. @type {(a: unknown) => unknown} */
export const searches = a => {
    const xs = /** @type {const} */ ([1, a, 'c', a])
    return [xs.some(isText), xs.find(isText), xs.findIndex(isText), xs.findLast(isText), xs.findLastIndex(isText)]
}

/** A missing initial value against an explicit `undefined`. @type {(a: unknown) => unknown} */
export const initials = a => [[a, 2].reduce((s, x) => [s, x]), [a, 2].reduce((s, x) => [s, x], undefined), none.reduce(s => s, undefined), [a, 2].reduceRight((s, x) => [s, x])]

/** An empty array with no initial value throws. @type {(a: unknown) => unknown} */
export const emptyReduce = a => none.reduceRight(s => [s, a])

/** An own member of an object shadows the built-in, given the arguments as the call passed them. @type {(a: unknown) => unknown} */
export const own = a => ({ map: (/** @type {readonly unknown[]} */ ...xs) => xs }).map(a)

/** A throw in the callback ends the iteration, at the item it throws for. @type {(a: unknown) => unknown} */
export const stops = a => [1, a, 3].find(x => {
    if (x === a) { throw 'stop' }
    return false
})

/** A check that throws its own value for `'c'` and `'d'`, which a program inlines where it is called. @type {(x: unknown) => undefined} */
const checked = x => {
    if (x === 'c') { throw 'c!' }
    if (x === 'd') { throw 'd!' }
    return undefined
}

/**
 * A `filter` callback that may throw through an inlined helper is L1's call: the first item it throws for ends the
 * iteration, with the value thrown. @type {(a: unknown) => unknown}
 */
export const filterChecked = a => [1, a, 'c', 'd', 2].filter(x => {
    checked(x)
    return x !== 1
})

/** The items in the other order: `'d'` throws first. @type {(a: unknown) => unknown} */
export const filterOrder = a => ['d', a, 'c'].filter(x => {
    checked(x)
    return x !== 'd'
})

/** The same callback with no item it throws for, unless `a` is one. @type {(a: unknown) => unknown} */
export const filterUnchecked = a => [1, a, 2].filter(x => {
    checked(x)
    return x !== 1
})

/** The searches of an array, `NaN` found only by `includes`, and of a string, from either end. @type {(a: any) => unknown} */
export const searchesWithout = a => {
    const xs = /** @type {const} */ ([1, NaN, a, 'c', a])
    const s = `x${String(a)}y${String(a)}`
    return [xs.includes(NaN), xs.indexOf(NaN), xs.includes(a), xs.indexOf(a), xs.lastIndexOf(a), xs.indexOf(a, -2), xs.lastIndexOf(a, -3), xs.lastIndexOf(a, undefined),
        s.includes(a), s.indexOf(a), s.lastIndexOf(a), s.indexOf(a, 3), s.lastIndexOf(a, 1), s.startsWith(a, 1), s.endsWith(a), s.endsWith('y', 2)]
}

/** Parts of an array and of a string: relative bounds, either order, a missing end against an explicit `undefined`. @type {(a: any) => unknown} */
export const parts = a => {
    const xs = /** @type {any} */ ([a, 1, [2, [3, [4]]], 'd'])
    const s = `ab${String(a)}cd`
    return [xs.slice(1), xs.slice(-2, undefined), xs.slice(2, 1), s.slice(1, -1), s.slice(-3), s.substring(4, 1), s.substring(2), s.charAt(1), s.charAt(9), s.codePointAt(0), s.codePointAt(99),
        xs.flat(), xs.flat(Infinity), xs.flat(0), xs.toReversed(), xs.toSpliced(1, 2, a, a), xs.toSpliced(1), xs.toSpliced(), xs.with(-1, a)]
}

/** Joins: items of every kind, `undefined` and `null` as nothing, nested arrays with commas, and concatenation. @type {(a: any) => unknown} */
export const joins = a => [[a, undefined, null, 1, [2, [3]], 'x'].join(), [a, 'b'].join(a), [a].concat(a, [a, [a]], 'z'), /** @type {any} */ (`${String(a)}`).concat(a, 1, null)]

/** A surrogate pair's code point, and a lone surrogate's. @type {(a: any) => unknown} */
export const codePoints = a => [`${String(a)}\u{1F600}`.codePointAt(1), `\uD800${String(a)}`.codePointAt(0)]

/** `with` outside the array throws `RangeError`. @type {(a: any) => unknown} */
export const withOutside = a => [a].with(1, a)

/** Replacements: the first and each match, the substitutions, an empty pattern, and a function given each match, its position and the string. @type {(a: any) => unknown} */
export const replaces = a => {
    const s = `x${String(a)}y${String(a)}`
    return [s.replace(a, '[$&]'), s.replaceAll(a, "$`|$'|$$|$1"), s.replaceAll('', '-'), s.replace('z', 'q'), s.replaceAll(a, (/** @type {unknown} */ m, /** @type {unknown} */ p) => `${String(m)}@${String(p)}`)]
}

/** Splits: by a separator, with a limit, by units, and without a separator. @type {(a: any) => unknown} */
export const splits = a => {
    const s = `p${String(a)}q${String(a)}${String(a)}r`
    return [s.split(a), s.split(a, 2), s.split(''), /** @type {any} */ (s).split(), s.split(a, 0), ''.split(a)]
}

/** Repeats, pads, trims and well-formed strings. @type {(a: any) => unknown} */
export const builds = a => {
    const s = /** @type {any} */ (` \t${String(a)}\u2028 `)
    const lone = /** @type {any} */ (`\uD800${String(a)}\uDE00`)
    return [String(a).repeat(3), String(a).padStart(7, 'ab'), String(a).padEnd(6), s.trim(), s.trimStart(), s.trimEnd(), lone.isWellFormed(), lone.toWellFormed(), s.isWellFormed()]
}

/** Upper and lower cases: maps to more than one code point, a pair past U+FFFF and the final sigma. @type {(a: any) => unknown} */
export const cases = a => {
    const s = /** @type {any} */ (`\u00DF${String(a)}\u{10428}\u0391\u03A3 \u0130`)
    return [s.toUpperCase(), s.toLowerCase(), String(a).toUpperCase()]
}

/** Number texts: fixed, exponential and precision, exact, with their roundings. @type {(a: any) => unknown} */
export const numberTexts = a => {
    const x = Number(a)
    return [x.toFixed(2), (x / 3).toExponential(4), (x * 1e-9).toPrecision(3), x.toExponential(), (x + 0.5).toFixed(0)]
}

/** Texts in a radix: an integer, a fraction, a bigint and a string. @type {(a: any) => unknown} */
export const radixTexts = a => {
    const x = Number(a)
    return [x.toString(16), (x / 3).toString(3), BigInt(x - x % 1).toString(36), String(a).toString(), x.toString()]
}

/** A negative count of `repeat` throws `RangeError`. @type {(a: any) => unknown} */
export const repeatNegative = a => String(a).repeat(-1)

/** Sorts: by strings, `undefined` last, by a comparison, and stable. @type {(a: any) => unknown} */
export const sorts = a => {
    /** @type {readonly unknown[]} */
    const xs = [3, undefined, a, 10, 2, 'b', a]
    /** @type {readonly (readonly unknown[])[]} */
    const pairs = [[2, 'a'], [1, a], [2, 'c'], [1, 'd']]
    return [xs.toSorted(), [5, 1, 4, 2, 3].toSorted((x, y) => y - x), pairs.toSorted((x, y) => Number(x[0]) - Number(y[0]))]
}
