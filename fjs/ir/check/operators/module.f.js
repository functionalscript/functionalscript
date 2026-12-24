/**
 * The types of the IR's operators over integers and floats, which the
 * [checker](../module.f.js) gives an `op` from its operands' types: a range
 * for an integer operator, exact at both ends within one word, and `f64`
 * or `f64c` for a float one.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Int, OpName, Type } from '../../types.ts'
 */

import { error, ok } from '../../../types/result/module.f.js'
import { greatest, least } from '../refinement/module.f.js'
import { asInt, bool, compareIn, f64, f64c, fits, int, u } from '../../module.f.js'
import { show } from '../../print/module.f.js'

/** @type {(t: Type) => boolean} */
export const isFloat = t => t[0] === 'f64' || t[0] === 'f64c'

/** A count in a message: `one operand`, `2 arguments`. @type {(k: number, noun: string) => string} */
export const count = (k, noun) => k === 1 ? `one ${noun}` : `${k} ${noun}s`

// operators

/** The least `2^k - 1` at or above `n`, for `n >= 0`. @type {(n: bigint) => bigint} */
export const ones = n => n === 0n ? 0n : (1n << BigInt(n.toString(2).length)) - 1n

/**
 * A bit operator's type, of two unsigned integers: `and` within the smaller
 * bound, `or` and `xor` within the ones of the larger, and a shift by a
 * count below 64 exact at both ends, as `mul` is.
 *
 * @type {(name: 'and' | 'or' | 'xor' | 'shl' | 'shr', a: Int, b: Int) => Result<Type, string>}
 */
const bitOp = (name, a, b) => {
    if (a[1] < 0n || b[1] < 0n) { return error(`${name} of ${show(a)} and ${show(b)}: a bit operator takes unsigned integers`) }
    /** @type {(hi: bigint) => Result<Type, string>} */
    const upTo = hi => fits(64)(int(0n, hi)) ? ok(int(0n, hi)) : error(`${name} of ${show(a)} and ${show(b)} is ${show(int(0n, hi))}, which needs more than one word`)
    switch (name) {
        case 'and': { return upTo(a[2] < b[2] ? a[2] : b[2]) }
        case 'or': case 'xor': { return upTo(ones(a[2] > b[2] ? a[2] : b[2])) }
        default: {
            if (b[2] >= 64n) { return error(`${name} of ${show(a)} by ${show(b)}: a shift count is below 64`) }
            if (name === 'shr') { return ok(int(a[1] >> b[2], a[2] >> b[1])) }
            const hi = upTo(a[2] << b[2])
            return hi[0] === 'error' ? hi : ok(int(a[1] << b[1], a[2] << b[2]))
        }
    }
}

/** @type {(name: OpName, a: Int, b: Int) => Result<Type, string>} */
const intOp = (name, a, b) => {
    /** @type {(lo: bigint, hi: bigint) => Result<Type, string>} */
    const range = (lo, hi) => {
        const t = int(lo, hi)
        return fits(64)(t) ? ok(t) : error(`${name} of ${show(a)} and ${show(b)} is ${show(t)}, which needs more than one word`)
    }
    switch (name) {
        case 'add': { return range(a[1] + b[1], a[2] + b[2]) }
        case 'sub': { return range(a[1] - b[2], a[2] - b[1]) }
        case 'mul': {
            const ends = [a[1] * b[1], a[1] * b[2], a[2] * b[1], a[2] * b[2]]
            return range(least(ends), greatest(ends))
        }
        case 'eq': case 'lt': case 'le': {
            return compareIn(a, b) === null ? error(`${name} of ${show(a)} and ${show(b)} needs more than one word`) : ok(bool)
        }
        case 'and': case 'or': case 'xor': case 'shl': case 'shr': { return bitOp(name, a, b) }
        // `div` or `rem`, the last operators of two integers: WASM's unsigned division traps on a zero divisor,
        // which the range rules out, so neither operator may fail.
        default: {
            return a[1] < 0n || b[1] < 1n ? error(`${name} of ${show(a)} and ${show(b)}: an integer ${name} takes an unsigned integer and a divisor that is never 0`)
                : name === 'div' ? ok(int(a[1] / b[2], a[2] / b[1]))
                : ok(int(0n, a[2] < b[2] - 1n ? a[2] : b[2] - 1n))
        }
    }
}

/** A float operator's type: `abs` keeps `f64c`, and every other result is an `f64`. @type {(name: OpName, a: Type) => Result<Type, string>} */
const floatOp = (name, a) => {
    switch (name) {
        case 'abs': { return ok(a) }
        case 'eq': case 'lt': case 'le': { return ok(bool) }
        case 'float': { return error(`float of ${show(a)}: float takes an integer`) }
        case 'canon': { return ok(f64c) }
        case 'to_bits': { return a[0] === 'f64c' ? ok(u(64)) : error(`to_bits of ${show(a)}: to_bits takes an f64c, whose one NaN has one bit pattern`) }
        case 'from_bits': { return error(`from_bits of ${show(a)}: from_bits takes an unsigned integer`) }
        case 'and': case 'or': case 'xor': case 'shl': case 'shr': { return error(`${name} of ${show(a)}: a bit operator takes unsigned integers`) }
        case 'rem': { return error(`rem of ${show(a)}: rem takes integers`) }
        default: { return ok(f64) }
    }
}

/**
 * An operator's type, from its operands' types: two integers or two
 * floats, or one for `neg`, `abs`, `sqrt` and `float`.
 *
 * @type {(name: OpName, args: readonly Type[]) => Result<Type, string>}
 */
export const opType = (name, args) => {
    const unary = name === 'neg' || name === 'abs' || name === 'sqrt' || name === 'float' || name === 'canon' || name === 'to_bits' || name === 'from_bits'
    if (args.length !== (unary ? 1 : 2)) {
        return error(`${name} takes ${count(unary ? 1 : 2, 'operand')}, not ${args.length}`)
    }
    // Brands open to their widths for ordinary ops; the result is a plain int.
    const ints = args.flatMap(t => {
        const i = asInt(t)
        return i === null ? [] : [i]
    })
    const [a, b] = ints
    if (ints.length === args.length) {
        return name === 'float'
            ? (-(1n << 53n) <= a[1] && a[2] <= 1n << 53n ? ok(f64c) : error(`float of ${show(a)}: a float holds the integers within ±2^53 only`))
            : name === 'from_bits' ? (0n <= a[1] && fits(64)(a) ? ok(f64) : error(`from_bits of ${show(a)}: from_bits takes an unsigned integer`))
            : name === 'to_bits' || name === 'canon' ? error(`${name} of ${show(a)}: ${name} takes a float`)
            : unary ? error(`${name} of an integer is not in this slice`)
            : intOp(name, a, b)
    }
    const texts = args.map(show).join(' and ')
    return args.every(isFloat) ? floatOp(name, args[0])
        : args.every(t => asInt(t) !== null || isFloat(t)) ? error(`${name} of ${texts}: the operands are integers or floats, not both`)
        : error(`${name} of ${texts}: an operator takes integers or floats`)
}
