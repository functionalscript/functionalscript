/**
 * The interface of L1's [native rows](../../wasm/runtime/l1/native/module.f.js)
 * as data: what a module of the [IR](../README.md) needs to know of the rows
 * of L1 that have no FunctionalScript body. A host binds them to the
 * `fjs:l1-native` imports, as
 * [l1-design.md](../../../doc/sasha-gil/wasm/l1-design.md#linking-and-substitution)
 * links them. Linking replaces each call of a row with a body of the IR,
 * so no host provides them, but for `numberPower`, the host's `pow`.
 *
 * - **A row's parameters take what its body checks.** `bigintEquals` takes
 *   two bigints, so a module casts a value of unknown kind first, as it does
 *   for L0's `to_f64`. Its values of `any` are sealed by
 *   [L0's Any](../l0/module.f.js), which a module that imports this
 *   imports too.
 * - **A row of numbers takes and gives floats.** `numberRemainder` is `%`
 *   on two numbers, which WASM has no instruction for, `numberPower` is `**`, and
 *   `numberShiftRight`, `numberShiftLeft`, `numberUnsignedShiftRight`,
 *   `numberAnd`, `numberOr` and `numberXor` are `>> << >>> & | ^`, which read each
 *   number as a 32-bit integer. They take and give `f64`s, not values of
 *   `any`, so no number is boxed to cross.
 * - **`numberToString` takes a float and answers an owned string**, the
 *   decimal spelling of the float, which object spread uses as an index
 *   key. The caller owns the string, as it owns what L0 makes.
 * - **`stringEqual` takes two strings and answers whether they hold the
 *   same units**: `===` of two strings. One box is equal at once, so a
 *   string compared with the literal it was made of costs no unit loop.
 * - **`stringBefore` takes two strings and answers whether the first sorts
 *   before the second**: `<` of two strings, unit by unit, a proper prefix
 *   first.
 * - **`arrayIndexOf` takes an array, a value that is no bigint and no
 *   function, and an index as a float**, and answers the first index from it
 *   on whose item is the value by `===`, or -1, as a float.
 * - **`stringToNumber` takes a string and answers a float**, the number its
 *   text spells, and **`stringToBigInt`** the bigint, of which a program's
 *   bigint literal is made (which may fail past NaNVM's size limit). **`bigintToString` takes a bigint and an integral
 *   radix from 2 to 36, as a float, and answers an owned string**, its spelling in the radix. Both join with L1's coercions.
 * - **Bigint arithmetic** takes and answers bigints: `bigintAdd`,
 *   `bigintSubtract`, `bigintMultiply`, `bigintShiftRight`, `bigintAnd`,
 *   `bigintOr`, `bigintXor` and `bigintNot` (which may fail past NaNVM's size limit),
 *   `bigintDivide` and `bigintRemainder` (which may fail on a zero
 *   divisor), and `bigintNegate`. **`bigintToNumber`** takes a bigint and
 *   answers its nearest float, for `Number(...)`. **`bigintLess`** takes two values
 *   of `any` (a bigint, number or string each) and answers a float,
 *   `1` / `0` / `-1`, for L1's mixed bigint comparisons.
 *
 * These are the rows that the slices read so far. Each joins with its first
 * caller.
 *
 * @module
 *
 * @import { Interface } from '../types.ts'
 */

import { any, string } from '../l0/module.f.js'
import { bool, f64, mayFail, only, signature } from '../module.f.js'

/** An array. */
const array = only(any, 'array')

/** What `arrayIndexOf` looks for: any value but a bigint and a function. */
const sought = only(any, 'undefined', 'null', 'boolean', 'number', 'string', 'array', 'object')

/** A bigint. */
const bigint = only(any, 'bigint')

const big2 = /** @type {const} */ ([['a', bigint], ['b', bigint]])

/** The interface of L1's native rows. @type {Interface} */
export const native = {
    abi: 'fjs:l1-native',
    types: [],
    functions: [
        ['bigintEquals', signature(big2, bool)],
        ['numberRemainder', signature([['a', f64], ['b', f64]], f64)],
        ['numberPower', signature([['a', f64], ['b', f64]], f64)],
        ['numberShiftRight', signature([['a', f64], ['b', f64]], f64)],
        ['numberShiftLeft', signature([['a', f64], ['b', f64]], f64)],
        ['numberUnsignedShiftRight', signature([['a', f64], ['b', f64]], f64)],
        ['numberAnd', signature([['a', f64], ['b', f64]], f64)],
        ['numberOr', signature([['a', f64], ['b', f64]], f64)],
        ['numberXor', signature([['a', f64], ['b', f64]], f64)],
        ['numberSqrt', signature([['a', f64]], f64)],
        ['numberToString', signature([['n', f64]], string)],
        ['stringToNumber', signature([['s', string]], f64)],
        ['stringEqual', signature([['a', string], ['b', string]], bool)],
        ['stringBefore', signature([['a', string], ['b', string]], bool)],
        ['arrayIndexOf', signature([['a', array], ['x', sought], ['from', f64]], f64)],
        ['stringToBigInt', mayFail(signature([['s', string]], bigint))],
        ['bigintToString', signature([['b', bigint], ['r', f64]], string)],
        ['bigintAdd', mayFail(signature(big2, bigint))],
        ['bigintSubtract', mayFail(signature(big2, bigint))],
        ['bigintMultiply', mayFail(signature(big2, bigint))],
        ['bigintDivide', mayFail(signature(big2, bigint))],
        ['bigintNegate', signature([['a', bigint]], bigint)],
        ['bigintRemainder', mayFail(signature(big2, bigint))],
        ['bigintShiftRight', mayFail(signature(big2, bigint))],
        ['bigintAnd', mayFail(signature(big2, bigint))],
        ['bigintOr', mayFail(signature(big2, bigint))],
        ['bigintXor', mayFail(signature(big2, bigint))],
        ['bigintNot', mayFail(signature([['a', bigint]], bigint))],
        ['bigintToNumber', signature([['b', bigint]], f64)],
        ['numberToBigInt', mayFail(signature([['a', f64]], bigint))],
        ['stringParseBigInt', mayFail(signature([['s', string]], bigint))],
        ['bigintLess', signature([['a', any], ['b', any]], f64)],
    ],
}
