import { assertEq } from '../../../../asserts/module.f.js'
import { admitted, written } from './module.f.js'

export const proof = {
    written: {
        numbers: () => {
            assertEq(written(1.5), 'bits 3ff8000000000000')
            assertEq(written(-0), 'bits 8000000000000000')
            assertEq(written(NaN), 'bits 7ff8000000000000')
        },
        strings: () => {
            assertEq(written(''), 'string')
            assertEq(written('hi\u{1F600}'), 'string 0068 0069 d83d de00')
        },
        shortBigints: () => {
            assertEq(written(0n), 'bits 7ff0000000000001')
            assertEq(written(5n), 'bits 7ff000000000000b')
            assertEq(written(-5n), 'bits fff000000000000b')
            assertEq(written((1n << 51n) - 1n), 'bits 7fffffffffffffff')
        },
        longBigints: () => {
            assertEq(written(1n << 51n), 'bigint + 00080000 00000000')
            assertEq(written(-(1n << 64n)), 'bigint - 00000001 00000000 00000000')
        },
        throw: { undefined: () => written(undefined) },
    },
    admitted: {
        numbers: () => {
            assertEq(admitted(1.5), 'fjs_number(1.5)')
            assertEq(admitted(-0), 'fjs_number(-0.0)')
            assertEq(admitted(NaN), 'fjs_number(0.0 / 0.0)')
            assertEq(admitted(Infinity), 'fjs_number(1.0 / 0.0)')
            assertEq(admitted(-Infinity), 'fjs_number(-1.0 / 0.0)')
        },
        strings: () => assertEq(admitted('a"b'), 'fjs_string_ascii("a\\"b")'),
        bigints: () => {
            assertEq(admitted(-5n), 'fjs_bigint_i64(INT64_C(-5))')
            assertEq(admitted(-(1n << 63n)), 'fjs_bigint_i64(INT64_MIN)')
        },
        arrays: () => {
            assertEq(admitted([]), 'fjs_array(0, (const uint64_t[]){ 0 })')
            assertEq(admitted([1, ['a']]), 'fjs_array(2, (const uint64_t[]){ fjs_number(1), fjs_array(1, (const uint64_t[]){ fjs_string_ascii("a") }) })')
        },
        objects: () => {
            assertEq(admitted({}), 'fjs_object(0, 0, 0)')
            assertEq(admitted({ x: 1, y: 2n }), 'fjs_object(2, (const char *const[]){ "x", "y" }, (const uint64_t[]){ fjs_number(1), fjs_bigint_i64(INT64_C(2)) })')
        },
        throw: { undefined: () => admitted(undefined), null: () => admitted(null) },
    },
}
