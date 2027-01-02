import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { check } from '../check/module.f.js'
import { l0 } from '../l0/module.f.js'
import { show } from '../print/module.f.js'
import { native } from './module.f.js'

export const proof = {
    // A row takes what its body checks: bigints of `any`, or floats.
    signatures: () => assertEq(native.functions.map(([f, { params, result }]) =>
        `${f}(${params.map(([k, t]) => `${k}: ${show(t)}`).join(', ')}) -> ${show(result)}`).join('; '), [
        'bigintEquals(a: any.only(bigint), b: any.only(bigint)) -> bool',
        'numberRemainder(a: f64, b: f64) -> f64',
        'numberPower(a: f64, b: f64) -> f64',
        'numberShiftRight(a: f64, b: f64) -> f64',
        'numberShiftLeft(a: f64, b: f64) -> f64',
        'numberUnsignedShiftRight(a: f64, b: f64) -> f64',
        'numberAnd(a: f64, b: f64) -> f64',
        'numberOr(a: f64, b: f64) -> f64',
        'numberXor(a: f64, b: f64) -> f64',
        'numberSqrt(a: f64) -> f64',
        'numberToString(n: f64) -> any.only(string)',
        'stringToNumber(s: any.only(string)) -> f64',
        'stringEqual(a: any.only(string), b: any.only(string)) -> bool',
        'stringBefore(a: any.only(string), b: any.only(string)) -> bool',
        'arrayIndexOf(a: any.only(array), x: any.only(undefined, null, boolean, number, string, array, object), from: f64) -> f64',
        'stringToBigInt(s: any.only(string)) -> any.only(bigint)',
        'bigintToString(b: any.only(bigint), r: f64) -> any.only(string)',
        'bigintAdd(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint)',
        'bigintSubtract(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint)',
        'bigintMultiply(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint)',
        'bigintDivide(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint)',
        'bigintNegate(a: any.only(bigint)) -> any.only(bigint)',
        'bigintRemainder(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint)',
        'bigintShiftRight(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint)',
        'bigintAnd(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint)',
        'bigintOr(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint)',
        'bigintXor(a: any.only(bigint), b: any.only(bigint)) -> any.only(bigint)',
        'bigintNot(a: any.only(bigint)) -> any.only(bigint)',
        'bigintToNumber(b: any.only(bigint)) -> f64',
        'numberToBigInt(a: f64) -> any.only(bigint)',
        'stringParseBigInt(s: any.only(string)) -> any.only(bigint)',
        'bigintLess(a: any, b: any) -> f64',
    ].join('; ')),
    // A module may import it beside L0, which seals its values of `any`, and not without.
    checked: () => {
        assertEq(assertOk(check({ imports: [...l0, ['Native', native]], functions: [], exports: [] })).imports.length, 6)
        assertEq(assertError(check({ imports: [['Native', native]], functions: [], exports: [] })), 'Native: no interface Any')
    },
}
