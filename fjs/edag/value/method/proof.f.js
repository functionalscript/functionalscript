/**
 * Built-in calls convert in language order, preserve callback failures and
 * format strings and numbers like the corresponding primitive host methods.
 *
 * @import { Exp } from '../../types.ts'
 * @import { EdagValue, Values, Function as ValueFunction } from '../types.ts'
 * @import { Invoke } from '../call/types.ts'
 */

import { assert, assertEq, assertOk, assertError, assertStructurallySame } from '../../../asserts/module.f.js'
import { ok, error } from '../../../types/result/module.f.js'
import { invoke, invokeWith, vm } from '../../amnesia/module.f.js'
import runtimeEdag from '../../../js/runtime/gen.edag.js'
import { read } from '../property/module.f.js'
import { toData } from '../to_unknown/module.f.js'
import { admits, hasMethod, method } from './module.f.js'

const undefinedValue = /** @type {const} */ (['undefined'])
const fn = /** @type {const} */ (['=>', 0, [], 5])
const coercible = /** @type {const} */ (['{}', [[':', 'valueOf', fn], [':', 'toString', fn]]])
const failure = error(/** @type {const} */ (['[]', ['failure']]))
/** @type {Invoke} */
const skipped = () => { assert(false, 'unexpected callback') }
/** @type {(receiver: EdagValue, key: string, args: Values, expected: EdagValue) => void} */
const check = (receiver, key, args, expected) => assertStructurallySame(assertOk(method(receiver, key, args, skipped, undefined)), expected)
/** @type {(receiver: EdagValue, key: string, args: Values) => void} */
const refuses = (receiver, key, args) => assertStructurallySame(assertError(method(receiver, key, args, skipped, undefined)), undefinedValue)
/**
 * A member body: for the receiver `'no'` it answers `undefined`, the name
 * no member of that receiver; for every other, the function answering its
 * first argument, the search a `startsWith` call passes.
 *
 * @type {ValueFunction}
 */
const body = ['=>', 1, [], ['?:', ['===', ['arg', 0], 'no'], ['undefined'], ['=>', 1, [], ['arg', 0]]]]
/** @type {(entries: readonly (readonly [string, EdagValue])[]) => import('../types.ts').Runtime} */
const table = entries => ['{}', entries.map(([name, value]) => [':', name, value])]
/**
 * A runtime whose `dot` answers `body`'s answer for the receiver under the
 * key `startsWith`, and `undefined` under every other key.
 *
 * @type {(body: EdagValue) => import('../types.ts').Runtime}
 */
const dispatching = body => table([['dot', ['=>', 2, [], ['?:', ['===', ['arg', 1], 'startsWith'], ['()', body, [['arg', 0]]], ['undefined']]]]])

export const proof = {
    availability: () => {
        /** @type {(receiver: EdagValue, key: string) => boolean} */
        const has = (receiver, key) => assertOk(hasMethod(receiver, key, undefined, skipped))
        for (const receiver of [null, undefinedValue]) { assertEq(has(receiver, 'toString'), false) }
        for (const receiver of [1, 'x', true, 1n, fn, ['[]', []], ['{}', []]]) {
            assertEq(has(/** @type {EdagValue} */ (receiver), 'toString'), true)
            assertEq(has(/** @type {EdagValue} */ (receiver), 'valueOf'), false)
            assertEq(has(/** @type {EdagValue} */ (receiver), 'missing'), false)
        }
        assertEq(has(['[]', []], 'map'), false)
        assertEq(has('x', 'map'), false)
        assertEq(has(['[]', []], 'concat'), false)
        assertEq(has('x', 'concat'), false)
        refuses(['[]', []], 'map', [fn])
        refuses(['[]', []], 'concat', [])
        refuses('x', 'concat', [])
        refuses(null, 'toString', [])
        refuses(1n, 'toFixed', [])
        refuses(1, 'missing', [])
    },
    stringification: () => {
        check(true, 'toString', [], 'true')
        check(['{}', []], 'toString', [], '[object Object]')
        check(fn, 'toString', [], '()=>5')
        check(['[]', [1, 2]], 'toString', [], '1,2')
        check('abc', 'toString', [coercible], 'abc')
        for (const receiver of [255, 255n]) {
            check(receiver, 'toString', [], '255')
            check(receiver, 'toString', [undefinedValue], '255')
            check(receiver, 'toString', ['16.9'], 'ff')
            for (const radix of [1, 37, NaN, Infinity, 2n]) { refuses(receiver, 'toString', [radix]) }
            assertEq(method(receiver, 'toString', [coercible], () => failure, undefined), failure)
        }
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
        check('a😀b', 'at', [10], undefinedValue)
        check('a😀b', 'charAt', [1], '\ud83d')
        check('a😀b', 'charCodeAt', [1], 0xD83D)
        check('abc', 'slice', [1], 'bc')
        check('abc', 'slice', [-2, -1], 'b')
        check('abc', 'substring', [2, 1], 'b')
        check('abc', 'substring', [1], 'bc')
        assertEq(assertOk(method('abc', 'slice', [0, coercible], () => ok(undefinedValue), undefined)), '')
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
    // runtime's `dot` answers it, asked
    // for the receiver and the key — the function of the arguments, or
    // `undefined` for a receiver the name is no member of — and the
    // function called with the arguments. Without one the call is the
    // `TypeError` of a VM that binds nothing: no runtime at all, one
    // without `dot`, one whose `dot` is no function, or a `dot` answering
    // `undefined`. A `dot` that throws, a body's first step, is that throw,
    // in the guard and in the call alike.
    runtime: () => {
        const runtime = dispatching(body)
        // bound only where a body answers a function: the guard of
        // `'abc'.startsWith?.()`, asked before any argument
        assertEq(assertOk(hasMethod('abc', 'startsWith', runtime, invoke)), true)
        assertEq(assertOk(hasMethod('no', 'startsWith', runtime, invoke)), false)
        assertEq(assertOk(hasMethod('abc', 'startsWith', undefined, invoke)), false)
        assertEq(assertOk(hasMethod('abc', 'codePointAt', undefined, invoke)), false)
        assertEq(assertOk(hasMethod('abc', 'slice', undefined, skipped)), true)
        assertEq(assertOk(hasMethod(1, 'startsWith', runtime, skipped)), false)
        assertEq(assertOk(method('abc', 'startsWith', ['ab'], invoke, runtime)), 'ab')
        assertStructurallySame(assertOk(method('abc', 'startsWith', [], invoke, runtime)), undefinedValue)
        assertStructurallySame(assertError(method('no', 'startsWith', ['ab'], invoke, runtime)), undefinedValue)
        refuses('abc', 'startsWith', ['ab'])
        refuses(1, 'startsWith', ['ab'])
        for (const missing of [table([]), table([['dot', 'x']]), dispatching(['=>', 1, [], ['undefined']])]) {
            assertStructurallySame(assertError(method('abc', 'startsWith', ['ab'], invoke, missing)), undefinedValue)
        }
        // `length` is no member name: the guard answers `false` without
        // asking `dot`, a throwing one included, and the call step reads
        // the own `length` instead, a number no call can make
        const throwing = table([['dot', ['=>', 2, [], ['throw', 'boom']]]])
        for (const receiver of [['[]', [1]], 'ab', ['=>', 0, [], 1]]) {
            assertEq(assertOk(hasMethod(/** @type {EdagValue} */ (receiver), 'length', throwing, invoke)), false)
            assertEq(admits(/** @type {EdagValue} */ (receiver), 'length'), false)
        }
        assertEq(assertError(hasMethod('abc', 'startsWith', throwing, invoke)), 'boom')
        assertEq(assertError(method('abc', 'startsWith', ['ab'], invoke, throwing)), 'boom')
        // a native name is answered natively where `dot` answers nothing,
        // and by `dot`'s callee where it answers one
        assertEq(assertOk(method('abc', 'slice', [1], invoke, runtime)), 'bc')
        const shadowing = table([['dot', ['=>', 2, [], ['=>', 0, [], 'dotted']]]])
        assertEq(assertOk(method('abc', 'slice', [1], invoke, shadowing)), 'dotted')
        assertEq(assertOk(hasMethod('abc', 'slice', shadowing, invoke)), true)
    },
    // The generated common runtime supplies map's only implementation. Its
    // callback receives element, index and the original represented receiver;
    // callback results and throws keep their identities across the shared body.
    runtimeMap: () => {
        const loaded = assertOk(read(vm({ frame: [], args: [] })(/** @type {Exp} */ (/** @type {unknown} */ (runtimeEdag))), 'runtime'))
        assert(loaded instanceof Array && loaded[0] === '{}')
        const invoke = invokeWith(loaded)
        const receiver = /** @type {const} */ (['[]', [4, 5]])
        const callback = /** @type {const} */ (['=>', 3, [], ['[]', [['arg', 0], ['arg', 1], ['arg', 2]]]])
        assertEq(assertOk(hasMethod(receiver, 'map', loaded, invoke)), true)
        assertEq(assertOk(hasMethod('x', 'map', loaded, invoke)), false)
        const argumentsResult = assertOk(method(receiver, 'map', [callback], invoke, loaded))
        assertStructurallySame(assertOk(toData(argumentsResult)), [[4, 0, [4, 5]], [5, 1, [4, 5]]])
        const receivers = assertOk(method(receiver, 'map', [['=>', 3, [], ['arg', 2]]], invoke, loaded))
        assert(receivers instanceof Array && receivers[0] === '[]')
        assertEq(receivers[1][0], receiver)
        assertEq(receivers[1][1], receiver)
        const child = /** @type {const} */ (['{}', []])
        const children = assertOk(method(['[]', [child]], 'map', [['=>', 1, [], ['arg', 0]]], invoke, loaded))
        assert(children instanceof Array && children[0] === '[]')
        assertEq(children[1][0], child)
        assertStructurallySame(assertOk(method(['[]', []], 'map', [callback], invoke, loaded)), ['[]', []])
        for (const args of /** @type {const} */ ([[], [null], [['{}', []]]])) {
            assertError(method(['[]', []], 'map', args, invoke, loaded))
        }
        const throws = /** @type {const} */ (['=>', 0, [child], ['throw', ['frame', 0]]])
        assertEq(assertError(method(receiver, 'map', [throws], invoke, loaded)), child)
        for (const missing of [table([]), table([['dot', 'x']]), dispatching(['=>', 1, [], ['undefined']])]) {
            assertEq(assertOk(hasMethod(receiver, 'map', missing, invoke)), false)
            assertStructurallySame(assertError(method(receiver, 'map', [callback], invoke, missing)), undefinedValue)
        }
    },
    runtimeReductions: () => {
        const loaded = assertOk(read(vm({ frame: [], args: [] })(/** @type {Exp} */ (/** @type {unknown} */ (runtimeEdag))), 'runtime'))
        assert(loaded instanceof Array && loaded[0] === '{}')
        const invoke = invokeWith(loaded)
        const receiver = /** @type {const} */ (['[]', [1, 2, 3]])
        const empty = /** @type {const} */ (['[]', []])
        const digit = /** @type {const} */ (['=>', 2, [], ['+', ['*', ['arg', 0], 10], ['arg', 1]]])
        const payload = /** @type {const} */ (['{}', []])
        const throws = /** @type {const} */ (['=>', 0, [payload], ['throw', ['frame', 0]]])
        for (const [key, expected] of /** @type {const} */ ([['reduce', 123], ['reduceRight', 321]])) {
            assertEq(assertOk(hasMethod(receiver, key, loaded, invoke)), true)
            assertEq(assertOk(method(receiver, key, [digit], invoke, loaded)), expected)
            assertEq(assertOk(method(receiver, key, [digit, 4], invoke, loaded)), 4000 + expected)
            assertEq(assertOk(method(empty, key, [throws, payload], invoke, loaded)), payload)
            assertStructurallySame(assertOk(method(empty, key, [throws, undefinedValue], invoke, loaded)), undefinedValue)
            assertEq(assertOk(method(['[]', [payload]], key, [throws], invoke, loaded)), payload)
            assertEq(assertError(method(empty, key, [digit], invoke, loaded)), 'TypeError: Reduce of empty array with no initial value')
            for (const args of /** @type {const} */ ([[], [null, 0], [['{}', []]]])) {
                assertEq(assertError(method(empty, key, args, invoke, loaded)), 'TypeError: unexpected type')
            }
            assertEq(assertError(method(receiver, key, [throws], invoke, loaded)), payload)
            const argumentsOfLast = /** @type {const} */ (['=>', 4, [], ['[]', [['arg', 0], ['arg', 1], ['arg', 2], ['arg', 3]]]])
            const single = /** @type {const} */ (['[]', [8]])
            const result = assertOk(method(single, key, [argumentsOfLast, 2], invoke, loaded))
            assert(result instanceof Array && result[0] === '[]')
            assertStructurallySame(result[1], [2, 8, 0, single])
            assertEq(result[1][3], single)
        }
    },
    reductionDispatch: () => {
        const receiver = /** @type {const} */ (['[]', [1]])
        const override = table([['dot', ['=>', 2, [], ['=>', 1, [], ['arg', 0]]]]])
        for (const key of /** @type {const} */ (['reduce', 'reduceRight'])) {
            assertEq(assertOk(method(receiver, key, ['override'], invoke, override)), 'override')
            const own = /** @type {const} */ (['{}', [[':', key, ['=>', 0, [], 'own']]]])
            assertEq(assertOk(vm({ frame: [], args: [], runtime: override })(['.', own, key, ['|()', []]])), 'own')
            for (const missing of /** @type {const} */ ([undefined, table([]), table([['dot', 'x']]), dispatching(body)])) {
                assertEq(assertOk(hasMethod(receiver, key, missing, invoke)), false)
                assertStructurallySame(assertError(method(receiver, key, [fn], invoke, missing)), undefinedValue)
                const run = vm({ frame: [], args: [], runtime: missing })
                assertStructurallySame(assertOk(run(['.', receiver, key, ['|?.()', [['throw', 'evaluated']]]])), undefinedValue)
            }
        }
    },
    // Both concat variants run the generated common body. Arrays spread
    // one level while preserving element identities; strings convert each
    // argument through the interpreter's normal String operation.
    runtimeConcat: () => {
        const loaded = assertOk(read(vm({ frame: [], args: [] })(/** @type {Exp} */ (/** @type {unknown} */ (runtimeEdag))), 'runtime'))
        assert(loaded instanceof Array && loaded[0] === '{}')
        const invoke = invokeWith(loaded)
        const child = /** @type {const} */ (['{}', []])
        const nested = /** @type {const} */ (['[]', [3]])
        const receiver = /** @type {const} */ (['[]', [child, 1]])
        const joined = assertOk(method(receiver, 'concat', [['[]', [2, nested]], 'ab', child, undefinedValue], invoke, loaded))
        assert(joined instanceof Array && joined[0] === '[]')
        assert(joined !== receiver)
        assertEq(joined[1][0], child)
        assertEq(joined[1][3], nested)
        assertEq(joined[1][5], child)
        assertStructurallySame(assertOk(toData(joined)), [{}, 1, 2, [3], 'ab', {}, undefined])
        const copied = assertOk(method(receiver, 'concat', [], invoke, loaded))
        assert(copied instanceof Array && copied[0] === '[]')
        assert(copied !== receiver)
        assertEq(copied[1][0], child)
        assertStructurallySame(assertOk(method(['[]', []], 'concat', [], invoke, loaded)), ['[]', []])

        assertEq(assertOk(method('x', 'concat', [1, null, undefinedValue], invoke, loaded)), 'x1nullundefined')
        assertEq(assertOk(method('x', 'concat', [], invoke, loaded)), 'x')
        assertEq(assertOk(method('x', 'concat', [coercible, coercible], invoke, loaded)), 'x55')
        assertEq(assertOk(method('x', 'concat', [['[]', [2, 3]]], invoke, loaded)), 'x2,3')
        const throwing = /** @type {const} */ (['{}', [[':', 'toString', ['=>', 0, [child], ['throw', ['frame', 0]]]]]])
        const later = /** @type {const} */ (['{}', [[':', 'toString', ['=>', 0, [], ['throw', 'later']]]]])
        assertEq(assertError(method('x', 'concat', [throwing, later], invoke, loaded)), child)
        assertEq(assertOk(hasMethod(receiver, 'concat', loaded, invoke)), true)
        assertEq(assertOk(hasMethod('x', 'concat', loaded, invoke)), true)
        assertEq(assertOk(hasMethod(1, 'concat', loaded, invoke)), false)
        for (const missing of [undefined, table([]), table([['dot', 'x']]), dispatching(['=>', 1, [], ['undefined']])]) {
            assertEq(assertOk(hasMethod(receiver, 'concat', missing, invoke)), false)
            assertEq(assertOk(hasMethod('x', 'concat', missing, invoke)), false)
            assertStructurallySame(assertError(method(receiver, 'concat', [], invoke, missing)), undefinedValue)
            assertStructurallySame(assertError(method('x', 'concat', [], invoke, missing)), undefinedValue)
        }
    },
    splitting: () => {
        check('a,b,c', 'split', [','], ['[]', ['a', 'b', 'c']])
        check('a,b,c', 'split', [',', 2], ['[]', ['a', 'b']])
        check('a,b,c', 'split', [], ['[]', ['a,b,c']])
        check('a,b,c', 'split', [',', 0], ['[]', []])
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
        /** @type {ValueFunction} */
        const callback = ['=>', 3, [], ['arg', 0]]
        /** @type {Invoke} */
        const replacement = (f, fixed, rest) => {
            assertEq(f, callback)
            assertEq(fixed[2], 'aba')
            assertStructurallySame(rest, ['[]', []])
            return ok(`${fixed[0]}${fixed[1]}`)
        }
        assertEq(assertOk(method('aba', 'replace', ['a', callback], replacement, undefined)), 'a0ba')
        assertEq(assertOk(method('aba', 'replaceAll', ['a', callback], replacement, undefined)), 'a0ba2')
        check('aba', 'replace', ['x', callback], 'aba')
        assertEq(assertOk(method('ab', 'replaceAll', ['', callback], () => ok('-'), undefined)), '-a-b-')
        assertEq(method('aba', 'replace', ['a', callback], () => failure, undefined), failure)
        assertEq(method('aba', 'replace', ['a', callback], f => f === callback ? ok(coercible) : failure, undefined), failure)
    },
}
