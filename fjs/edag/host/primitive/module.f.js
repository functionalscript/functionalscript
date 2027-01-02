/**
 * Operators on host primitives: unary `+`, `-`, `~`, `Number` and `BigInt`,
 * binary arithmetic and bitwise operators, and the relations.
 *
 * Unary plus applies ToNumber and fails on a bigint; negation and
 * complement apply ToNumeric and keep a bigint. `Number` converts either
 * numeric type; `BigInt` converts a primitive to an exact integer and fails
 * on what is none.
 *
 * Binary addition concatenates if either primitive is a string. Otherwise
 * binary arithmetic applies ToNumeric to both operands: numbers and bigints
 * cannot mix. Bigint division and remainder by zero, and exponentiation
 * with a negative exponent, fail. `&`, `|`, `^`, `<<` and `>>` use signed
 * 32-bit numbers or exact bigints after the same conversion and check; a
 * number's shift count wraps modulo 32, and a negative bigint count
 * reverses the shift. Unsigned `>>>` answers an unsigned 32-bit number and
 * fails for a bigint.
 *
 * A power of two numbers is [our own](../../../types/number/pow/module.f.js)
 * and not the engine's, so that a value computed by the compiler does not
 * depend on the engine that runs it.
 *
 * Two strings compare by UTF-16 code unit. A bigint compares exactly with a
 * number and by integer parsing with a string. `NaN`, `undefined` and an
 * invalid bigint and string comparison succeed with `false`.
 *
 * An operator's own failure carries `undefined`. Callers evaluate operands,
 * propagate failures and convert containers and functions to primitives in
 * language order, an ordinary object by the number hint, addition's
 * default conversion included.
 *
 * @module
 * @import { Primitive, Value } from '../types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { RequiredMap } from '../../../types/object/types.ts'
 */

import { fromString } from '../../../types/number/from_string/module.f.js'
import { pow } from '../../../types/number/pow/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'

/** The number that a primitive other than a bigint converts to. @type {(value: Exclude<Primitive, bigint>) => number} */
const numberOf = value => typeof value === 'string' ? fromString(value) : Number(value)

/** Abstract ToNumber of a primitive: a bigint is a failure. @type {(value: Primitive) => Result<number, Value>} */
export const toNumber = value => typeof value === 'bigint' ? error(undefined) : ok(numberOf(value))

/** Whether two numeric primitives have an ordering: an invalid integer string has neither. @type {(a: string | number | bigint, b: string | number | bigint) => boolean} */
const ordered = (a, b) => a >= b || a < b

/**
 * Explicit BigInt conversion of a primitive. A bigint and string comparison
 * uses StringToBigInt: either ordering succeeds exactly when the string is
 * valid, whitespace and non-decimal prefixes included. The string is
 * checked that way before the host conversion, so that a malformed one is
 * a failure and no throw.
 *
 * @type {(value: Primitive) => Result<bigint, Value>}
 */
const toBigInt = value => {
    switch (typeof value) {
        case 'bigint': { return ok(value) }
        case 'boolean': { return ok(value ? 1n : 0n) }
        case 'number': { return Number.isInteger(value) ? ok(BigInt(value)) : error(undefined) }
        case 'string': { return ordered(value, 0n) ? ok(BigInt(value)) : error(undefined) }
        default: { return error(undefined) }
    }
}

/** ToNumeric keeps a bigint and otherwise applies ToNumber. @type {(value: Primitive) => number | bigint} */
const toNumeric = value => typeof value === 'bigint' ? value : numberOf(value)

/** @type {RequiredMap<'+' | '-' | '~' | 'Number' | 'BigInt', (value: Primitive) => Result<number | bigint, Value>>} */
export const unary = {
    '+': toNumber,
    '-': value => ok(-toNumeric(value)),
    '~': value => ok(~toNumeric(value)),
    Number: value => ok(Number(toNumeric(value))),
    BigInt: toBigInt,
}

/**
 * Convert primitive operands and select the operation of their one numeric type.
 *
 * @type {(
 *   number: (a: number, b: number) => number,
 *   bigint: (a: bigint, b: bigint) => Result<bigint, Value>
 * ) => (a: Primitive, b: Primitive) => Result<number | bigint, Value>}
 */
const numeric = (number, bigint) => (a, b) => {
    const left = toNumeric(a)
    const right = toNumeric(b)
    if (typeof left === 'number' && typeof right === 'number') { return ok(number(left, right)) }
    if (typeof left === 'bigint' && typeof right === 'bigint') { return bigint(left, right) }
    return error(undefined)
}

const add = numeric((a, b) => a + b, (a, b) => ok(a + b))

/** @type {RequiredMap<'+' | '-' | '*' | '/' | '%' | '**' | '&' | '|' | '^' | '<<' | '>>' | '>>>', (a: Primitive, b: Primitive) => Result<string | number | bigint, Value>>} */
export const binary = {
    '+': (a, b) => typeof a === 'string' || typeof b === 'string' ? ok(String(a) + String(b)) : add(a, b),
    '-': numeric((a, b) => a - b, (a, b) => ok(a - b)),
    '*': numeric((a, b) => a * b, (a, b) => ok(a * b)),
    '/': numeric((a, b) => a / b, (a, b) => b === 0n ? error(undefined) : ok(a / b)),
    '%': numeric((a, b) => a % b, (a, b) => b === 0n ? error(undefined) : ok(a % b)),
    '**': numeric(pow, (a, b) => b < 0n ? error(undefined) : ok(a ** b)),
    '&': numeric((a, b) => a & b, (a, b) => ok(a & b)),
    '|': numeric((a, b) => a | b, (a, b) => ok(a | b)),
    '^': numeric((a, b) => a ^ b, (a, b) => ok(a ^ b)),
    '<<': numeric((a, b) => a << b, (a, b) => ok(a << b)),
    '>>': numeric((a, b) => a >> b, (a, b) => ok(a >> b)),
    '>>>': numeric((a, b) => a >>> b, () => error(undefined)),
}

/** A string stays one, for the lexical and the bigint and string comparisons. @type {(value: Primitive) => string | number | bigint} */
const comparable = value => typeof value === 'string' ? value : toNumeric(value)

/** @type {(operator: (a: string | number | bigint, b: string | number | bigint) => boolean) => (a: Primitive, b: Primitive) => Result<boolean, Value>} */
const relation = operator => (a, b) => {
    const left = comparable(a)
    const right = comparable(b)
    return ok(typeof left === 'number' || typeof right === 'number'
        ? operator(toNumeric(left), toNumeric(right))
        : operator(left, right))
}

/** @type {RequiredMap<'<' | '<=' | '>' | '>=', (a: Primitive, b: Primitive) => Result<boolean, Value>>} */
export const relational = {
    '<': relation((a, b) => a < b),
    '<=': relation((a, b) => a <= b),
    '>': relation((a, b) => a > b),
    '>=': relation((a, b) => a >= b),
}
