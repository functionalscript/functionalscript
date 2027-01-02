/**
 * Built-in calls convert in language order, preserve callback failures and
 * format strings and numbers like the corresponding primitive host methods.
 *
 * @import { Function as HostFunction, Object as HostObject, Value, Values } from '../types.ts'
 * @import { Invoke } from '../call/types.ts'
 */

import { assert, assertEq, assertOk, assertError, assertStructurallySame } from '../../../asserts/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { admits, callee, hasMethod, method } from './module.f.js'

/** @type {HostFunction} */
const fn = () => ['=>', 0, [], 5]
const coercible = /** @type {const} */ ({ valueOf: fn, toString: fn })
const failure = error(/** @type {const} */ (['failure']))
/** @type {Invoke} */
const skipped = () => { assert(false, 'unexpected callback') }
/** @type {(receiver: Value, key: string, args: Values, expected: Value) => void} */
const check = (receiver, key, args, expected) => assertStructurallySame(assertOk(method(receiver, key, args, skipped, undefined)), expected)
/** @type {(receiver: Value, key: string, args: Values) => void} */
const refuses = (receiver, key, args) => assertEq(assertError(method(receiver, key, args, skipped, undefined)), undefined)

/** A fixture function: its capture names what {@link invoke} answers for it. @type {(length: number, tag: string) => HostFunction} */
const tagged = (length, tag) => () => ['=>', length, [tag], 0]

const first = tagged(1, 'first')
const dotted = tagged(0, 'dotted')

/**
 * Makes the calls of {@link tagged}'s functions. `dot` answers `first`,
 * the function answering its first argument, under the key `startsWith`
 * for every receiver but `'no'`, and `undefined` otherwise; `shadow`
 * answers `dotted` for every receiver and key; `none` answers `undefined`
 * and every other tag throws `'boom'`.
 *
 * @type {Invoke}
 */
const invoke = (f, fixed) => {
    const description = f()
    assert(description[0] === '=>')
    const [receiver, key] = fixed
    switch (description[2][0]) {
        case 'dot': { return ok(key === 'startsWith' && receiver !== 'no' ? first : undefined) }
        case 'first': { return ok(receiver) }
        case 'shadow': { return ok(dotted) }
        case 'dotted': { return ok('dotted') }
        case 'none': { return ok(undefined) }
        default: { return error('boom') }
    }
}

/** @type {HostObject} */
const runtime = { dot: tagged(2, 'dot') }
/** Runtimes that answer no callee. @type {readonly (HostObject | undefined)[]} */
const missing = [undefined, {}, { dot: 'x' }, { dot: tagged(2, 'none') }]

export const proof = /** @type {const} */ ({
    availability: () => {
        /** @type {(receiver: Value, key: string) => boolean} */
        const has = (receiver, key) => assertOk(hasMethod(receiver, key, undefined, skipped))
        for (const receiver of [null, undefined]) { assertEq(has(receiver, 'toString'), false) }
        for (const receiver of [1, 'x', true, 1n, fn, [], {}]) {
            assertEq(has(receiver, 'toString'), true)
            assertEq(has(receiver, 'valueOf'), false)
            assertEq(has(receiver, 'missing'), false)
        }
        assertEq(has([], 'map'), false)
        assertEq(has('x', 'map'), false)
        assertEq(has([], 'concat'), false)
        assertEq(has('x', 'concat'), false)
        refuses([], 'map', [fn])
        refuses([], 'concat', [])
        refuses('x', 'concat', [])
        refuses(null, 'toString', [])
        refuses(1n, 'toFixed', [])
        refuses(1, 'missing', [])
    },
    stringification: () => {
        check(true, 'toString', [], 'true')
        check({}, 'toString', [], '[object Object]')
        check(fn, 'toString', [], '()=>5')
        check([1, 2], 'toString', [], '1,2')
        check('abc', 'toString', [coercible], 'abc')
        for (const receiver of [255, 255n]) {
            check(receiver, 'toString', [], '255')
            check(receiver, 'toString', [undefined], '255')
            check(receiver, 'toString', ['16.9'], 'ff')
            for (const radix of [1, 37, NaN, Infinity, 2n]) { refuses(receiver, 'toString', [radix]) }
            assertEq(method(receiver, 'toString', [coercible], () => failure, undefined), failure)
        }
    },
    // An integer above 2 ** 53 is exact, where Node's own digits are not. A fraction is refused.
    radix: () => {
        check(1e21, 'toString', [36], '5v1j4f4ds79m9s')
        check(1e21, 'toString', [7], '5135235413265003022550266')
        check(-(2 ** 60), 'toString', [2], `-1${'0'.repeat(60)}`)
        check(-0, 'toString', [2], '0')
        check(0.1, 'toString', [10], '0.1')
        check(NaN, 'toString', [2], 'NaN')
        check(-Infinity, 'toString', [36], '-Infinity')
        for (const receiver of [0.1, 1.5, -5e-324]) { for (const radix of [2, 3, 36]) { refuses(receiver, 'toString', [radix]) } }
    },
    numberFormatting: () => {
        check(1.25, 'toFixed', [1], '1.3')
        check(1.25, 'toFixed', [], '1')
        check(1.25, 'toExponential', [], '1.25e+0')
        check(1.25, 'toPrecision', [], '1.25')
        check(1.25, 'toExponential', [1], '1.3e+0')
        check(1.25, 'toPrecision', [2], '1.3')
        check(1.25, 'toFixed', [NaN], '1')
        for (const key of ['toFixed', 'toExponential', 'toPrecision']) {
            refuses(1, key, [-1])
            refuses(1, key, [101])
            refuses(1, key, [1n])
            assertEq(method(1, key, [coercible], () => failure, undefined), failure)
            assertEq(assertOk(method(1, key, [coercible], () => ok(2), undefined)), key === 'toFixed' ? '1.00' : key === 'toPrecision' ? '1.0' : '1.00e+0')
        }
        refuses(Infinity, 'toFixed', [101])
        check(Infinity, 'toExponential', [101], 'Infinity')
        check(NaN, 'toPrecision', [0], 'NaN')
        refuses(1, 'toPrecision', [0])
    },
    simpleStrings: () => {
        check('a\ud800', 'isWellFormed', [], false)
        check('ab', 'isWellFormed', [], true)
        check('a\ud800', 'toWellFormed', [], 'a\ufffd')
        check(' x ', 'trim', [], 'x')
        check(' x ', 'trimStart', [], 'x ')
        check(' x ', 'trimEnd', [], ' x')
        check('aBß\ud800', 'toLowerCase', [], 'abß\ud800')
        check('aBß\ud800', 'toUpperCase', [], 'ABSS\ud800')
    },
    indexing: () => {
        check('a😀b', 'at', [-1], 'b')
        check('a😀b', 'at', [10], undefined)
        check('a😀b', 'charAt', [1], '\ud83d')
        check('a😀b', 'charCodeAt', [1], 0xD83D)
        check('abc', 'slice', [1], 'bc')
        check('abc', 'slice', [-2, -1], 'b')
        check('abc', 'substring', [2, 1], 'b')
        check('abc', 'substring', [1], 'bc')
        assertEq(assertOk(method('abc', 'slice', [0, coercible], () => ok(undefined), undefined)), '')
        for (const key of ['at', 'charAt', 'charCodeAt', 'slice', 'substring']) {
            assertEq(method('abc', key, [coercible], () => failure, undefined), failure)
        }
        for (const key of ['slice', 'substring']) { assertEq(method('abc', key, [0, coercible], () => failure, undefined), failure) }
    },
    repetitionAndPadding: () => {
        check('ab', 'repeat', [2.9], 'abab')
        check('ab', 'repeat', [-0.9], '')
        refuses('ab', 'repeat', [-1])
        refuses('ab', 'repeat', [Infinity])
        check('ab', 'padStart', [4], '  ab')
        check('ab', 'padEnd', [4], 'ab  ')
        check('ab', 'padStart', [5, 'xy'], 'xyxab')
        check('ab', 'padEnd', [5, 'xy'], 'abxyx')
        for (const key of ['padStart', 'padEnd']) {
            check('ab', key, [2.9, coercible], 'ab')
            check('ab', key, [NaN, coercible], 'ab')
            assertEq(method('ab', key, [4, coercible], () => failure, undefined), failure)
        }
    },
    searches: () => {
        check('abcabc', 'includes', ['bc'], true)
        check('abcabc', 'indexOf', ['bc', 2], 4)
        check('abcabc', 'lastIndexOf', ['bc'], 4)
        check('abcabc', 'lastIndexOf', ['bc', NaN], 4)
        check('abcabc', 'endsWith', ['bc'], true)
        for (const key of ['includes', 'indexOf', 'lastIndexOf', 'endsWith']) {
            assertEq(method('abc', key, [coercible], () => failure, undefined), failure)
            assertEq(method('abc', key, ['x', coercible], () => failure, undefined), failure)
        }
    },
    // `startsWith` has no native case, and neither has `codePointAt`: the
    // runtime's `dot` answers it, asked for the receiver and the key — the
    // function of the arguments, or `undefined` for a receiver the name is
    // no member of — and the function called with the arguments. Without
    // one the call is the `TypeError` of a VM that binds nothing: no
    // runtime at all, one without `dot`, one whose `dot` is no function,
    // or a `dot` answering `undefined`. A `dot` that throws, a body's
    // first step, is that throw, in the guard and in the call alike.
    runtime: () => {
        assertEq(assertOk(callee(runtime, 'startsWith', 'abc', invoke)), first)
        assertEq(assertOk(callee(runtime, 'slice', 'abc', invoke)), undefined)
        // bound only where a body answers a function: the guard of
        // `'abc'.startsWith?.()`, asked before any argument
        assertEq(assertOk(hasMethod('abc', 'startsWith', runtime, invoke)), true)
        assertEq(assertOk(hasMethod('no', 'startsWith', runtime, invoke)), false)
        assertEq(assertOk(hasMethod('abc', 'codePointAt', undefined, invoke)), false)
        assertEq(assertOk(hasMethod('abc', 'slice', undefined, skipped)), true)
        assertEq(assertOk(hasMethod(1, 'startsWith', runtime, skipped)), false)
        assertEq(assertOk(method('abc', 'startsWith', ['ab'], invoke, runtime)), 'ab')
        assertEq(assertOk(method('abc', 'startsWith', [], invoke, runtime)), undefined)
        assertEq(assertError(method('no', 'startsWith', ['ab'], invoke, runtime)), undefined)
        refuses(1, 'startsWith', ['ab'])
        for (const none of missing) {
            assertEq(assertOk(callee(none, 'startsWith', 'abc', invoke)), undefined)
            assertEq(assertOk(hasMethod('abc', 'startsWith', none, invoke)), false)
            assertEq(assertError(method('abc', 'startsWith', ['ab'], invoke, none)), undefined)
            // the names only the runtime's bodies answer
            for (const key of ['map', 'concat', 'reduce', 'reduceRight']) {
                assertEq(assertOk(hasMethod([1], key, none, invoke)), false)
                assertEq(assertError(method([1], key, [fn], invoke, none)), undefined)
            }
            assertEq(assertOk(hasMethod('x', 'concat', none, invoke)), false)
            assertEq(assertError(method('x', 'concat', [], invoke, none)), undefined)
        }
        // `length` is no member name: the guard answers `false` without
        // asking `dot`, a throwing one included, and the call step reads
        // the own `length` instead, a number no call can make
        const throwing = /** @type {const} */ ({ dot: tagged(2, 'throw') })
        for (const receiver of [[1], 'ab', fn]) {
            assertEq(assertOk(hasMethod(receiver, 'length', throwing, invoke)), false)
            assertEq(admits(receiver, 'length'), false)
        }
        assertEq(assertError(hasMethod('abc', 'startsWith', throwing, invoke)), 'boom')
        assertEq(assertError(method('abc', 'startsWith', ['ab'], invoke, throwing)), 'boom')
        // a native name is answered natively where `dot` answers nothing,
        // and by `dot`'s callee where it answers one
        assertEq(assertOk(method('abc', 'slice', [1], invoke, runtime)), 'bc')
        const shadowing = /** @type {const} */ ({ dot: tagged(2, 'shadow') })
        assertEq(assertOk(method('abc', 'slice', [1], invoke, shadowing)), 'dotted')
        assertEq(assertOk(hasMethod('abc', 'slice', shadowing, invoke)), true)
        // the callee is called with the arguments alone, whatever the name
        for (const key of ['map', 'reduce', 'concat']) {
            assertEq(assertOk(hasMethod([1], key, shadowing, invoke)), true)
            assertEq(assertOk(method([1], key, [fn], invoke, shadowing)), 'dotted')
        }
    },
    splitting: () => {
        check('a,b,c', 'split', [','], ['a', 'b', 'c'])
        check('a,b,c', 'split', [',', 2], ['a', 'b'])
        check('a,b,c', 'split', [], ['a,b,c'])
        check('a,b,c', 'split', [',', 0], [])
        assertEq(method('a,b', 'split', [coercible], () => failure, undefined), failure)
        assertEq(method('a,b', 'split', [',', coercible], () => failure, undefined), failure)
    },
    replacementStrings: () => {
        check('aba', 'replace', ['a', '$&!'], 'a!ba')
        check('aba', 'replaceAll', ['a', '$&!'], 'a!ba!')
        check('ab', 'replaceAll', ['', '-'], '-a-b-')
        assertEq(method('aba', 'replace', [coercible, '!'], () => failure, undefined), failure)
        assertEq(method('aba', 'replace', ['x', coercible], () => failure, undefined), failure)
    },
    replacementCallbacks: () => {
        /** @type {HostFunction} */
        const callback = () => ['=>', 3, [], ['arg', 0]]
        /** @type {Invoke} */
        const replacement = (f, fixed, rest) => {
            assertEq(f, callback)
            assertEq(fixed[2], 'aba')
            assertStructurallySame(rest, [])
            return ok(`${fixed[0]}${fixed[1]}`)
        }
        assertEq(assertOk(method('aba', 'replace', ['a', callback], replacement, undefined)), 'a0ba')
        assertEq(assertOk(method('aba', 'replaceAll', ['a', callback], replacement, undefined)), 'a0ba2')
        check('aba', 'replace', ['x', callback], 'aba')
        assertEq(assertOk(method('ab', 'replaceAll', ['', callback], () => ok('-'), undefined)), '-a-b-')
        assertEq(method('aba', 'replace', ['a', callback], () => failure, undefined), failure)
        assertEq(method('aba', 'replace', ['a', callback], f => f === callback ? ok(coercible) : failure, undefined), failure)
    },
})
