import { assert, assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import {
    call, get, objectSpread, toIterable,
    at, charCodeAt, entry as l1Entry, every, filter,
    mapMethod, flatMapMethod, someMethod, findMethod, findIndexMethod, findLastMethod, findLastIndexMethod, reduceMethod, reduceRightMethod,
    includesMethod, indexOfMethod, lastIndexOfMethod, sliceMethod, concatMethod, joinMethod, flatMethod, withMethod, toReversedMethod, toSplicedMethod,
    charAtMethod, codePointAtMethod, substringMethod, startsWithMethod, endsWithMethod, toSortedMethod,
    replaceMethod, replaceAllMethod, splitMethod, repeatMethod, padStartMethod, padEndMethod, trimMethod, trimStartMethod, trimEndMethod,
    isWellFormedMethod, toWellFormedMethod, toUpperCaseMethod, toLowerCaseMethod, toFixedMethod, toExponentialMethod, toPrecisionMethod, toStringMethod,
    hasEntry as l1HasEntry, inOperator, refMapRead, refMapWrite, requireObjectCoercible,
    objectKeys, objectValues, objectEntries, objectFromEntries, objectIs, numberIsFinite, numberIsNaN, numberIsInteger,
    numberIsSafeInteger, mathAbs, mathClz32, mathImul, mathLog2, mathSqrt, mathTrunc, mathFloor, mathCeil, mathMax, mathMin, fromCharCode, tryFold, toIntegerOrInfinity,
    add, bigInt, bitwiseAnd, bitwiseNot, bitwiseOr, bitwiseXor, divide, exponentiate, greaterThan, greaterThanOrEqual, lessThan, lessThanOrEqual, multiply, negate, remainder,
    number, shiftLeft, shiftRight, subtract, unsignedShiftRight,
    functionText, stringEquals, stringLess, strictEquals, toBoolean, toNumber, toNumeric,
    toPrimitive, toPropertyKey, toString, typeOf,
} from './module.f.js'
import { entry, hasEntry } from '../../../types/object/entry/module.f.js'
import { empty } from '../../../types/ref_map/module.f.js'
import { runtime } from '../../../js/runtime/module.f.js'
import { error } from './error/module.f.js'
import { structurallySame } from '../../../types/object/structurally_same/module.f.js'

/** A function value. @type {(a: unknown) => unknown} */
const f = a => a

const a = /** @type {const} */ ([1])
const o = /** @type {const} */ ({ a: 1 })

/** Values of every kind, with the edge cases of each operation. */
const values = /** @type {readonly unknown[]} */ ([
    undefined, null, true, false,
    0, -0, NaN, 1, -1.5, Infinity, -Infinity,
    '', 'a', 'ab', 'b', 'B', '\u{1F600}', '\uffff', '0', 'false',
    0n, 1n, -1n, 0x1_0000_0000_0000_0000n,
    a, [1], [], o, { a: 1 }, {}, f, () => 0,
])

/**
 * Values every coercion converts without a throw: {@link values} but the
 * bigints, which `ToNumber` refuses, and objects with conversion methods of
 * their own.
 */
const convertible = /** @type {readonly unknown[]} */ ([
    ...values.filter(v => typeof v !== 'bigint'),
    [1, [2, [3, null]], undefined, 'a', true, {}, -0, 1e21],
    [[]], [null], [undefined, undefined],
    { valueOf: () => 7 },
    { toString: () => '12' },
    { valueOf: () => 7, toString: () => 'seven' },
    { valueOf: () => ({}), toString: () => '8' },
    { valueOf: 5, toString: () => '9' },
    { toString: () => [], valueOf: () => true },
    { toString: undefined, valueOf: () => null },
    { valueOf: () => undefined },
])

/** {@link convertible} and the bigints, the operands of the operators. */
const operands = [...convertible, ...values.filter(v => typeof v === 'bigint'), 2n, -7n, '7', '1e3', ' 12 ', 'x1']

/** Whether a value's primitive, a number preferred, is a string. @type {(v: unknown) => boolean} */
const stringy = v => typeof toPrimitive(v, false) === 'string'

/** Whether one of two values is a bigint and the other is not. @type {(x: unknown, y: unknown) => boolean} */
const mixed = (x, y) => (typeof x === 'bigint') !== (typeof y === 'bigint')

/** Receivers of every kind but the nullish ones, for the member read. */
const receivers = /** @type {readonly unknown[]} */ (['ab', '', '\u{1F600}', [10, 20], [], { a: 1, 0: 'z', '1.5': 'f', length: 3, '1e+21': 'e' }, {}, f, 5, true, 1n])

/** Number and string keys, indexes and not. */
const keys = /** @type {readonly unknown[]} */ ([0, 1, 2, -0, -1, 1.5, NaN, Infinity, 1e21, 0xffff_ffff, 0x1_0000_0000, '0', '1', '2', '01', '-0', '1.5', ' 1', '', 'a', 'length', '4294967295', '4294967296', '99999999999'])

/**
 * A receiver's own member under a key, with no prototype, as NaNVM reads
 * one: its own enumerable entry, and the `length` a string, an array and a
 * function have, which is own and not enumerable.
 *
 * @type {(r: unknown, k: unknown) => unknown}
 */
const own = (r, k) => String(k) === 'length' && (typeof r === 'string' || typeof r === 'function' || r instanceof Array)
    ? r.length
    : entry(r, String(k))

/** The strings of {@link values}. */
const strings = values.filter(v => typeof v === 'string')

/** `[x, y]` for every `x` and `y` of `list`, each pair in both orders and each value with itself. */
const pairs = /** @type {<T>(list: readonly T[]) => readonly (readonly [T, T])[]} */ (list => list.flatMap(x => list.map(y => /** @type {const} */ ([x, y]))))

/** A fold step that adds the item to the state. @type {(x: unknown, s: unknown) => readonly [boolean, unknown]} */
const sum = (x, s) => [false, /** @type {number} */ (s) + /** @type {number} */ (x)]

/** A fold step that stops at the first item above 2, else counts. @type {(x: unknown, s: unknown) => readonly [boolean, unknown]} */
const firstBig = (x, s) => /** @type {number} */ (x) > 2 ? [true, ['found', x, s]] : [false, /** @type {number} */ (s) + 1]

/** A fold's completion that tags its last state. @type {(s: unknown) => unknown} */
const done = s => ['done', s]

/** A fold step that appends the item to the state. @type {(x: unknown, s: unknown) => readonly [boolean, unknown]} */
const collect = (x, s) => [false, [.../** @type {unknown[]} */ (s), x]]

/**
 * fdlibm's `log2` of inputs where an implementation may err: around binade
 * edges, the halving point near `sqrt(2)`, near `1`, subnormals, and others,
 * each with its answer, as Node 26 gives it.
 *
 * @type {readonly (readonly [number, number])[]}
 */
const fdlibmLog2 = [[5e-324, -1074], [1e-323, -1073], [1.5e-323, -1072.415037499279], [2e-323, -1072], [8.095e-320, -1060], [1.2142e-319, -1059.415037499279], [1.14475e-319, -1059.500029576248], [1.61895e-319, -1059], [2.2250738585072014e-308, -1022], [2.225073858507202e-308, -1022], [3.337610787760802e-308, -1021.4150374992788], [3.14672453438873e-308, -1021.5000023352844], [3.1467245343887295e-308, -1021.5000023352844], [3.1467296279827175e-308, -1021.5], [4.4501477170144023e-308, -1021], [4.450147717014403e-308, -1021], [4.450147717014404e-308, -1021], [6.675221575521604e-308, -1020.4150374992788], [6.29344906877746e-308, -1020.5000023352844], [6.293449068777459e-308, -1020.5000023352844], [6.293459255965435e-308, -1020.5], [8.900295434028805e-308, -1020], [3.054936363499605e-151, -500], [3.0549363634996054e-151, -500], [4.582404545249407e-151, -499.41503749927887], [4.320325444149467e-151, -499.5000023352844], [4.3203254441494666e-151, -499.5000023352844], [4.3203324374478846e-151, -499.5], [6.109872726999209e-151, -499], [1.1102230246251565e-16, -53], [1.1102230246251568e-16, -53], [1.6653345369377348e-16, -52.415037499278846], [1.570089917183725e-16, -52.50000233528444], [1.5700899171837248e-16, -52.50000233528444], [1.5700924586837752e-16, -52.5], [2.2204460492503128e-16, -52], [0.5, -1], [0.5000000000000001, -0.9999999999999997], [0.75, -0.4150374992788438], [0.7071056365966797, -0.5000023352844387], [0.7071056365966796, -0.5000023352844389], [0.7071067811865476, -0.4999999999999999], [0.9999999999999999, -1.6017132519074588e-16], [1, 0], [1.0000000000000002, 3.203426503814917e-16], [1.5, 0.5849625007211562], [1.4142112731933594, 0.49999766471556123], [1.4142112731933592, 0.499997664715561], [1.4142135623730951, 0.5000000000000001], [1.9999999999999998, 0.9999999999999999], [2, 1], [2.0000000000000004, 1.0000000000000002], [3, 1.584962500721156], [2.8284225463867188, 1.4999976647155613], [2.8284225463867183, 1.499997664715561], [2.8284271247461903, 1.5], [3.9999999999999996, 1.9999999999999998], [4503599627370496, 52], [4503599627370497, 52], [6755399441055744, 52.584962500721154], [6369041362976768, 52.49999766471556], [6369041362976767, 52.49999766471556], [6369051672525773, 52.5], [9007199254740991, 53], [9007199254740992, 53], [9007199254740994, 53], [13510798882111488, 53.584962500721154], [12738082725953536, 53.49999766471556], [12738082725953534, 53.49999766471556], [12738103345051546, 53.5], [18014398509481982, 54], [3.273390607896142e+150, 500], [3.2733906078961426e+150, 500], [4.910085911844213e+150, 500.58496250072113], [4.6292658992519874e+150, 500.4999976647156], [4.629265899251987e+150, 500.4999976647156], [4.629273392631434e+150, 500.5], [6.546781215792283e+150, 501], [4.49423283715579e+307, 1022], [4.494232837155791e+307, 1022], [6.741349255733685e+307, 1022.5849625007212], [6.355794742661493e+307, 1022.4999976647156], [6.355794742661492e+307, 1022.4999976647156], [6.355805030768232e+307, 1022.5], [8.988465674311579e+307, 1023], [8.98846567431158e+307, 1023], [8.988465674311582e+307, 1023], [1.348269851146737e+308, 1023.5849625007212], [1.2711589485322986e+308, 1023.4999976647156], [1.2711589485322984e+308, 1023.4999976647156], [1.2711610061536464e+308, 1023.5], [1.9142135623730951, 0.9367517954398241], [0.9142135623730951, -0.12939687338221978], [1.25, 0.32192809488736235], [0.875, -0.19264507794239588], [1.6642135623730951, 0.7348405810792018], [1.1642135623730951, 0.2193557293076736], [1.0625, 0.0874628412503394], [0.96875, -0.04580368961312479], [1.4767135623730951, 0.5623900141734621], [1.3517135623730951, 0.43478946676415936], [1.00390625, 0.005624549193878107], [0.998046875, -0.0028205190623786626], [1.4181198123730951, 0.5039794263816684], [1.4103073123730951, 0.49600956668668844], [1.0000152587890625, 0.000022013611360340496], [0.9999923706054688, -0.000011006931643385186], [1.4142288211621576, 0.5000155660086547], [1.4141983035840326, 0.49998443382339364], [1.0000000149011612, 2.1497831197679756e-8], [0.9999999925494194, -1.0748915718968372e-8], [1.4142135772742563, 0.5000000152012624], [1.414213547471934, 0.4999999847987377], [1.0000000074505806, 1.0748915638882709e-8], [0.9999999962747097, -5.3744578494734774e-9], [1.4142135698236757, 0.5000000076006312], [1.4142135549225145, 0.49999999239936893], [1.0000000000009095, 1.3121234959619935e-12], [0.9999999999995453, -6.560617479814443e-13], [1.4142135623740046, 0.5000000000009279], [1.4142135623721857, 0.4999999999990723], [1.4142135623730954, 0.5000000000000003], [1.414213562373095, 0.4999999999999999], [5, 2.321928094887362], [6, 2.584962500721156], [7, 2.807354922057604], [9, 3.169925001442312], [10, 3.321928094887362], [11, 3.4594316186372973], [100, 6.643856189774724], [1000, 9.965784284662087], [1000000, 19.931568569324174], [123456789, 26.879430932860473], [1000000000000001, 49.82892142331043], [0.1, -3.321928094887362], [0.3, -1.7369655941662063], [0.7, -0.5145731728297583], [1e-300, -996.5784284662087], [1e+300, 996.5784284662087], [2.718281828459045, 1.4426950408889634], [3.141592653589793, 1.6514961294723187]]

/** That two numbers are the same, `NaN` and the sign of `0` too. @type {(x: number, y: number, name: string) => void} */
const sameBits = (x, y, name) => assert(Object.is(x, y), name)

/** Each argument as passed: the own member a method's call of an object reaches. @type {(...xs: readonly unknown[]) => unknown} */
const all = (...xs) => xs

/** Arrays that the read members run over. @type {readonly unknown[]} */
const readArrays = [[], [1, NaN, 'a', -0, null, undefined, [2, [3, [4]]], 'a', 0], [[], [[]], 'b']]
/** Strings that the read members run over. @type {readonly unknown[]} */
const readStrings = ['', 'abcab', 'a\u{1F600}b\uD800', '\uDC00\uD83D', '\uD800y', 'undefined1null']
/** Argument lists: none, an explicit `undefined`, every kind of position, and searches. @type {readonly (readonly unknown[])[]} */
const readArgLists = [
    [], [undefined], [undefined, undefined], ['a'], ['b', 1], ['ab', -2], [NaN], [NaN, NaN], [1], [-1], [-2], [0, 2], [1, -1], [-Infinity], [Infinity],
    [2, undefined], [undefined, 1], ['1', '3'], [1.5, 0], [-0], [0, -0], [1, 1, 'x', 'y'], [0, 0, 'z'], [-1, 9, 'w'], [3, Infinity], [9, -9],
    [[1], [2, [3]]], [[3, [4]], 'x', null], [null], [null, 2], ['', 5], ['', -1], ['\uD800'], ['ab', 3], ['\u{1F600}', 1], [true], [{ toString: () => 'b' }, { valueOf: () => 1 }],
]
/** @typedef {(o: unknown, args: readonly unknown[]) => unknown} Method */
/** @typedef {(o: any, args: readonly unknown[]) => unknown} Twin */
/** The read members: each with its twin in JavaScript and its receivers. @type {readonly (readonly [Method, Twin, readonly unknown[]])[]} */
const reads = [
    [includesMethod, (o, xs) => o.includes(...xs), [...readArrays, ...readStrings]],
    [indexOfMethod, (o, xs) => o.indexOf(...xs), [...readArrays, ...readStrings]],
    [lastIndexOfMethod, (o, xs) => o.lastIndexOf(...xs), [...readArrays, ...readStrings]],
    [sliceMethod, (o, xs) => o.slice(...xs), [...readArrays, ...readStrings]],
    [concatMethod, (o, xs) => o.concat(...xs), [...readArrays, ...readStrings]],
    [joinMethod, (o, xs) => o.join(...xs), readArrays],
    [flatMethod, (o, xs) => o.flat(...xs), readArrays],
    [toReversedMethod, (o, xs) => o.toReversed(...xs), readArrays],
    [toSplicedMethod, (o, xs) => o.toSpliced(...xs), readArrays],
    [charAtMethod, (o, xs) => o.charAt(...xs), readStrings],
    [codePointAtMethod, (o, xs) => o.codePointAt(...xs), readStrings],
    [substringMethod, (o, xs) => o.substring(...xs), readStrings],
    [startsWithMethod, (o, xs) => o.startsWith(...xs), readStrings],
    [endsWithMethod, (o, xs) => o.endsWith(...xs), readStrings],
]

/** An object whose own members of L1's method names each answer the arguments as passed. */
const ownReads = /** @type {const} */ ({
    includes: all, indexOf: all, lastIndexOf: all, slice: all, concat: all, join: all, flat: all, with: all, toReversed: all, toSpliced: all,
    charAt: all, codePointAt: all, substring: all, startsWith: all, endsWith: all, toSorted: all,
    replace: all, replaceAll: all, split: all, repeat: all, padStart: all, padEnd: all, trim: all, trimStart: all, trimEnd: all,
    isWellFormed: all, toWellFormed: all, toUpperCase: all, toLowerCase: all,
    toFixed: all, toExponential: all, toPrecision: all,
})

/** Strings that the string builds run over. @type {readonly string[]} */
const buildStrings = ['', 'a', 'abcab', 'aaa', ' \t\n a b \u00a0\u2028\ufeff', '\u1680\u2000x\u200a\u3000\u0085', 'a\u{1F600}b', '\ud800a\udc00', 'x\ud83d', '\ude00y', '$a$']
/** A replacement that shows its arguments. @type {(...xs: readonly unknown[]) => unknown} */
const atJoined = (...xs) => xs.join('|')
/** @type {readonly (readonly unknown[])[]} */
const replaceArgs = [[], ['a'], ['a', 'X'], ['', '-'], ['ab', '[$&]'], ['a', '$$'], ['b', '$`'], ['b', "$'"], ['a', '$1$<n>$'], ['a', '$$&'],
    ['aa', 'b'], ['z', 'y'], [undefined, 'u'], [1, 2], ['a', atJoined], ['', atJoined], ['a', null], [{ toString: () => 'b' }, { toString: () => '$&!' }]]
/** @type {readonly (readonly unknown[])[]} */
const splitArgs = [[], [undefined], [','], ['a'], [''], ['', 2], ['a', 1], ['a', 0], [undefined, 0], ['ab'], ['b', -1], ['a', 4_294_967_297], ['a', NaN], ['a', '2'], [null], ['\ud800']]
/** @type {readonly (readonly unknown[])[]} */
const repeatArgs = [[], [0], [1], [3], ['2'], [2.9], [NaN], [-0.5], [null], [undefined]]
/** @type {readonly (readonly unknown[])[]} */
const padArgs = [[], [5], [5, '-'], [9, 'xyz'], [7, ''], [2, 'q'], [-1], [NaN], [6, undefined], [6, null], [6, 12], ['8', '\u{1F600}'], [Infinity, '']]
/**
 * Strings with their upper and lower cases, as Unicode 17 maps them: maps to
 * more than one code point, code points past U+FFFF, lone surrogates and the
 * final sigma's contexts.
 *
 * @type {readonly (readonly [string, string, string])[]}
 */
const caseGoldens = [
    ['', '', ''],
    // U+0345 is cased and case-ignorable: the final sigma context skips it.
    ['\u0345\u03A3', '\u0399\u03A3', '\u0345\u03C3'],
    ['A\u03A3\u0345', 'A\u03A3\u0399', 'a\u03C2\u0345'],
    ['aZ09!', 'AZ09!', 'az09!'],
    ['\u0100\u0101\u0130', '\u0100\u0100\u0130', '\u0101\u0101i\u0307'],
    ['stra\u00DFe \uFB00 \u0149', 'STRASSE FF \u02BCN', 'stra\u00DFe \uFB00 \u0149'],
    ['\u0130I\u0131i', '\u0130III', 'i\u0307i\u0131i'],
    ['\u{10400}\u{10428}\u{1E900}', '\u{10400}\u{10400}\u{1E900}', '\u{10428}\u{10428}\u{1E922}'],
    ['\uD800a\uDC00', '\uD800A\uDC00', '\uD800a\uDC00'],
    ['\u01C5\u1E9E\u2126', '\u01C4\u1E9E\u2126', '\u01C6\u00DF\u03C9'],
    ['\u0390\u1F80', '\u0399\u0308\u0301\u1F08\u0399', '\u0390\u1F80'],
    ['\u0391\u03A3', '\u0391\u03A3', '\u03B1\u03C2'],
    ['\u03A3', '\u03A3', '\u03C3'],
    ['\u0391\u03A3\u0391', '\u0391\u03A3\u0391', '\u03B1\u03C3\u03B1'],
    ["\u0391'\u03A3'", "\u0391'\u03A3'", "\u03B1'\u03C2'"],
    ["\u0391\u03A3'\u0391", "\u0391\u03A3'\u0391", "\u03B1\u03C3'\u03B1"],
    ['\u0391 \u03A3', '\u0391 \u03A3', '\u03B1 \u03C3'],
    ['\u{10400}\u03A3\u{E0001}', '\u{10400}\u03A3\u{E0001}', '\u{10428}\u03C2\u{E0001}'],
    ['\u03A3\u{10400}', '\u03A3\u{10400}', '\u03C3\u{10428}'],
    ['a\u0345\u03A3', 'A\u0399\u03A3', 'a\u0345\u03C2'],
]

/** Numbers that the number texts write: ties, carries, the ends of the ranges, subnormals and the non-finite. @type {readonly number[]} */
const textNumbers = [0, -0, 1, -1, 0.5, 2.5, -2.5, 1.005, 1.45, 9.995, 999.9999, 123.456, 0.1, 25, 1e20, 1e21, -1e21, 1e-6, 1e-7, -1e-10, 5e-324, 1.7976931348623157e308, NaN, Infinity, -Infinity]
/** The digits arguments of `toFixed` and `toExponential`, in their range. @type {readonly unknown[]} */
const textDigits = [undefined, 0, 1, 2, 3, 10, 20, 100, 1.9, '3', null]
/** The digits arguments of `toPrecision`, in its range. @type {readonly unknown[]} */
const precisions = [undefined, 1, 2, 3, 10, 21, 100, 1.9, '3', true]
/** The number texts: each with its name, its twin in JavaScript and its digits arguments. @type {readonly (readonly [string, (o: unknown, xs: readonly unknown[]) => unknown, (o: any, xs: readonly any[]) => unknown, readonly unknown[]])[]} */
const numberTexts = [
    ['toFixed', toFixedMethod, (o, xs) => o.toFixed(...xs), textDigits],
    ['toExponential', toExponentialMethod, (o, xs) => o.toExponential(...xs), textDigits],
    ['toPrecision', toPrecisionMethod, (o, xs) => o.toPrecision(...xs), precisions],
]
/** Texts that the number texts write, exactly, by the method, the number and its digits argument. @type {readonly (readonly [(o: unknown, xs: readonly unknown[]) => unknown, number, readonly unknown[], string])[]} */
const textGoldens = [
    [toFixedMethod, 1.005, [2], '1.00'], [toFixedMethod, 2.5, [0], '3'], [toFixedMethod, -2.5, [0], '-3'], [toFixedMethod, -1e-10, [2], '-0.00'], [toFixedMethod, -0, [2], '0.00'],
    [toFixedMethod, 1e21, [2], '1e+21'], [toFixedMethod, 0.000001, [7], '0.0000010'], [toFixedMethod, 123.456, [10], '123.4560000000'],
    [toFixedMethod, 5e-324, [2], '0.00'], [toFixedMethod, 0.5, [0], '1'], [toFixedMethod, 1.45, [1], '1.4'],
    [toExponentialMethod, 123_456, [2], '1.23e+5'], [toExponentialMethod, 0, [], '0e+0'], [toExponentialMethod, 0.00015, [], '1.5e-4'],
    [toExponentialMethod, 9.995, [2], '9.99e+0'], [toExponentialMethod, 99.5, [0], '1e+2'], [toExponentialMethod, 5e-324, [3], '4.941e-324'], [toExponentialMethod, 1e21, [], '1e+21'],
    [toPrecisionMethod, 123.456, [4], '123.5'], [toPrecisionMethod, 0.000001234, [2], '0.0000012'], [toPrecisionMethod, 1e-7, [1], '1e-7'], [toPrecisionMethod, 123_456, [2], '1.2e+5'],
    [toPrecisionMethod, 99.99, [3], '100'], [toPrecisionMethod, 0, [3], '0.00'], [toPrecisionMethod, 1.5, [], '1.5'], [toPrecisionMethod, -1.25, [2], '-1.3'],
]

/** Values whose `toString` the proof calls: numbers past the precision, fractions, the ends, and every other kind. @type {readonly unknown[]} */
const radixValues = [0, -0, 1, -7.25, 0.1, 1 / 3, 255.5, 2 ** 53 + 2, 1e21, 1e300, 1.7976931348623157e308, 5e-324, 0.9999999999999999, NaN, -Infinity,
    0n, -255n, 2n ** 64n, 'ab', true, [1, [2, null], 'x'], f]
/** The radix arguments of `toString`, in range. @type {readonly unknown[]} */
const radixes = [undefined, 2, 3, 7, 10, 16, 36, '8', 16.9]
/**
 * A number's text in a radix other than 10 is the engine's own where the
 * number has a fraction or is past `2 ** 53` (JavaScriptCore and
 * SpiderMonkey write other digits): L1 writes V8's, as Node 26 gives them.
 *
 * @type {(x: unknown, r: unknown) => boolean}
 */
const engineOwn = (x, r) => typeof x === 'number' && r !== undefined && r !== 10 && x === x && x !== Infinity && x !== -Infinity
    && (x % 1 !== 0 || x > 0x20_0000_0000_0000 || x < -0x20_0000_0000_0000)
/** V8's texts of numbers in radixes other than 10. @type {readonly (readonly [number, number, string])[]} */
const radixGoldens = [
    [-7.25, 2, '-111.01'],
    [-7.25, 3, '-21.0202020202020202020202020202021'],
    [-7.25, 7, '-10.151515151515151515'],
    [-7.25, 16, '-7.4'],
    [-7.25, 36, '-7.9'],
    [0.1, 2, '0.0001100110011001100110011001100110011001100110011001101'],
    [0.1, 3, '0.0022002200220022002200220022002201'],
    [0.1, 7, '0.04620462046204620463'],
    [0.1, 16, '0.1999999999999a'],
    [0.1, 36, '0.3lllllllllm'],
    [1 / 3, 2, '0.010101010101010101010101010101010101010101010101010101'],
    [1 / 3, 3, '0.1'],
    [1 / 3, 7, '0.2222222222222222222'],
    [1 / 3, 16, '0.55555555555554'],
    [1 / 3, 36, '0.c'],
    [255.5, 2, '11111111.1'],
    [255.5, 3, '100110.11111111111111111111111111112'],
    [255.5, 7, '513.33333333333333334'],
    [255.5, 16, 'ff.8'],
    [255.5, 36, '73.i'],
    [2 ** 53 + 2, 2, '100000000000000000000000000000000000000000000000000010'],
    [2 ** 53 + 2, 3, '1121202011211211122211100012101111'],
    [2 ** 53 + 2, 7, '5350140446150306056'],
    [2 ** 53 + 2, 16, '20000000000002'],
    [2 ** 53 + 2, 36, '2gosa7pa2gy'],
    [1e21, 2, '1101100011010111001001101011011100010111011110101000000000000000000000'],
    [1e21, 3, '100010202110111202020110202012022200000000000'],
    [1e21, 7, '5135235413265003022600000'],
    [1e21, 16, '3635c9adc5dea00000'],
    [1e21, 36, '5v1j4f4ds7c000'],
    [1e300, 2, '1011111100100001111001000100000000000011101011001110000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [1e300, 3, '20222221112102120111122202200001200000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [1e300, 7, '6562255533065302131000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [1e300, 16, '17e43c8800759c00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [1e300, 36, 'fhgyjdfcg7s00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [1.7976931348623157e308, 2, '1111111111111111111111111111111111111111111111111111100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [1.7976931348623157e308, 3, '10020200012020012100112000100111212000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [1.7976931348623157e308, 7, '42326224003605451334000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [1.7976931348623157e308, 16, 'fffffffffffff800000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [1.7976931348623157e308, 36, '1a1e4vngaiqo0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'],
    [5e-324, 2, '0.000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001'],
    [5e-324, 3, '0.00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001'],
    [5e-324, 7, '0.00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000002'],
    [5e-324, 16, '0.00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000004'],
    [5e-324, 36, '0.0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003'],
    [0.9999999999999999, 2, '0.11111111111111111111111111111111111111111111111111111'],
    [0.9999999999999999, 3, '0.222222222222222222222222222222222'],
    [0.9999999999999999, 7, '0.6666666666666666666'],
    [0.9999999999999999, 16, '0.fffffffffffff8'],
    [0.9999999999999999, 36, '0.zzzzzzzzzza'],
]
/** An object with its own `toString`, which answers its arguments. */
const ownText = /** @type {const} */ ({ toString: all })

/** The string members that build a string: each with its name, its twin in JavaScript and its argument lists. @type {readonly (readonly [string, (o: unknown, xs: readonly unknown[]) => unknown, (o: any, xs: readonly any[]) => unknown, readonly (readonly unknown[])[]])[]} */
const builds = [
    ['replace', replaceMethod, (o, xs) => o.replace(...xs), replaceArgs],
    ['replaceAll', replaceAllMethod, (o, xs) => o.replaceAll(...xs), replaceArgs],
    ['split', splitMethod, (o, xs) => o.split(...xs), splitArgs],
    ['repeat', repeatMethod, (o, xs) => o.repeat(...xs), repeatArgs],
    ['padStart', padStartMethod, (o, xs) => o.padStart(...xs), padArgs],
    ['padEnd', padEndMethod, (o, xs) => o.padEnd(...xs), padArgs],
    ['trim', trimMethod, o => o.trim(), [[]]],
    ['trimStart', trimStartMethod, o => o.trimStart(), [[]]],
    ['trimEnd', trimEndMethod, o => o.trimEnd(), [[]]],
    ['isWellFormed', isWellFormedMethod, o => o.isWellFormed(), [[]]],
    ['toWellFormed', toWellFormedMethod, o => o.toWellFormed(), [[]]],
    ['toUpperCase', toUpperCaseMethod, o => o.toUpperCase(), [[]]],
    ['toLowerCase', toLowerCaseMethod, o => o.toLowerCase(), [[]]],
]

/** Items of every kind that `toSorted` orders. @type {readonly unknown[]} */
const sortMixed = [3, undefined, 1, 'b', 'a', [2], 10, 2, undefined, -0, 0, null, 'B', '\u{1F600}', '\uffff', true]
/** Numbers that `toSorted` orders. @type {readonly number[]} */
const sortNumbers = [5, 4, 3, 2, 1, 0, -1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1.5, -Infinity, Infinity]
/** Comparisons of any items, and none. @type {readonly (((x: any, y: any) => unknown) | undefined)[]} */
const anyComparisons = [undefined, () => 0, () => NaN, (x, y) => String(x).length - String(y).length]
/** Comparisons of numbers. @type {readonly ((x: any, y: any) => unknown)[]} */
const numericComparisons = [(x, y) => x - y, (x, y) => y - x, (x, y) => x < y ? -1 : x > y ? 1 : 0, (x, y) => String(y - x)]
/** Pairs whose sort shows stability: equal by the first item. @type {readonly unknown[]} */
const sortPairs = [[2, 'a'], [1, 'b'], [2, 'c'], [1, 'd'], [0, 'e'], [2, 'f'], [1, 'g']]
/** Compares two pairs by their first items. @type {(x: any, y: any) => number} */
const byFirst = (x, y) => x[0] - y[0]
/** An item whose string throws. */
const throwingString = /** @type {const} */ ({ toString: () => { throw 'boom' } })

export const proof = {
    // Math.log2's contract is fdlibm's log2 (FreeBSD e_log2.c), bit for bit: what Node 26 (V8 14.6) answers. Other
    // engines, and newer V8 (LLVM libc, correctly rounded), may answer another last bit, so the proof checks the
    // contract's own values, not the engine's `Math.log2`: the special values, every power of two, and fdlibm's answers
    // around binade edges, the halving point, `1`, `sqrt(2)`, subnormals and rounding-sensitive inputs.
    log2: () => {
        for (const [x, y] of [[0, -Infinity], [-0, -Infinity], [-1, NaN], [-5e-324, NaN], [Infinity, Infinity], [-Infinity, NaN], [NaN, NaN], [1, 0]]) {
            sameBits(mathLog2(x), y, String(x))
        }
        let r = { x: 5e-324, k: -1074 }
        while (r.k <= 1023) {
            sameBits(mathLog2(r.x), r.k, String(r.x))
            r = { x: r.x * 2, k: r.k + 1 }
        }
        for (const [x, y] of fdlibmLog2) { sameBits(mathLog2(x), y, String(x)) }
    },
    // `toUpperCase` and `toLowerCase` answer the goldens of Unicode 17, which Node 26 (ICU 78) applies: another engine
    // may apply another version of Unicode, so the proof checks the goldens, not the engine at hand.
    cases: () => {
        for (const [s, upper, lower] of caseGoldens) {
            assertEq(toUpperCaseMethod(s, []), upper)
            assertEq(toLowerCaseMethod(s, []), lower)
        }
    },
    // `toFixed`, `toExponential` and `toPrecision` write a number's text exactly, as JavaScript does, and throw each its
    // `RangeError` for digits out of range; another kind calls its own member.
    numberTexts: () => {
        for (const [name, method, twin, digits] of numberTexts) {
            for (const x of textNumbers) {
                for (const d of digits) {
                    const xs = d === undefined ? [] : [d]
                    assertEq(method(x, xs), twin(x, xs), `${name}(${String(x)}, ${String(d)})`)
                }
            }
            assertStructurallySame(method(ownReads, [1]), [1])
        }
        for (const [method, x, xs, t] of textGoldens) {
            assertEq(method(x, xs), t)
        }
    },
    // `toString` writes a number or a bigint in a radix, as V8 writes it, and every other kind as `ToString` does; an
    // object calls its own.
    radixTexts: () => {
        for (const x of radixValues) {
            for (const r of radixes) {
                const xs = r === undefined ? [] : [r]
                if (!engineOwn(x, r)) { assertEq(toStringMethod(x, xs), /** @type {any} */ (x).toString(...xs), `${String(x)}.toString(${String(r)})`) }
            }
        }
        for (const [x, r, text] of radixGoldens) { assertEq(toStringMethod(x, [r]), text, `${String(x)}.toString(${String(r)})`) }
        assertEq(toStringMethod(255, [16]), 'ff')
        assertEq(toStringMethod(0.1, [3]), '0.0022002200220022002200220022002201')
        assertEq(toStringMethod(2 ** 53 + 2, [3]), '1121202011211211122211100012101111')
        assertEq(toStringMethod(-(2n ** 70n), [32]), '-100000000000000')
        // The rounding carries over a last digit `8`: `0.23888…` in radix 9.
        assertEq(toStringMethod(22 / 81, [9]), '0.24')
        assertStructurallySame(toStringMethod(ownText, [16]), [16])
    },
    // `typeOf` is the `typeof` operator.
    typeOf: () => {
        for (const v of values) { assertEq(typeOf(v), typeof v) }
    },
    // `toBoolean` is JavaScript's own `ToBoolean`.
    toBoolean: () => {
        for (const v of values) { assertEq(toBoolean(v), !!v, String(v)) }
    },
    // `strictEquals` is `===` on every pair, and so on itself for each
    // value but `NaN`.
    strictEquals: () => {
        for (const [x, y] of pairs(values)) { assertEq(strictEquals(x, y), x === y, `${String(x)} ${String(y)}`) }
        assert(strictEquals(-0, 0))
        assert(!strictEquals(NaN, NaN))
        assert(strictEquals(a, a))
        assert(!strictEquals(a, [1]))
    },
    // `stringEquals` and `stringLess` are `===` and `<` on every pair of
    // strings, by UTF-16 unit, so `'\uffff'` sorts after an astral
    // character's leading surrogate.
    strings: () => {
        for (const [x, y] of pairs(strings)) {
            assertEq(stringEquals(x, y), x === y, `${x} ${y}`)
            assertEq(stringLess(x, y), x < y, `${x} ${y}`)
        }
        assert(stringLess('\u{1F600}', '\uffff'))
    },
    // `toString` and `toPropertyKey` are `String` and a computed key, and
    // `toNumber` is `Number`, which is unary `+` on all but a bigint, and no
    // bigint is here, on every convertible value: an array joined,
    // nested arrays too, and an object through its own `toString` and
    // `valueOf`, a non-function or a non-primitive answer skipped.
    coercions: () => {
        for (const v of convertible) {
            assertEq(toString(v), String(v))
            assertEq(toPropertyKey(v), Object.keys({ [/** @type {string} */ (v)]: 0 })[0])
            assert(Object.is(toNumber(v), Number(v)), String(v))
        }
        for (const v of values.filter(v => typeof v === 'bigint')) { assertEq(toString(v), String(v)) }
        // `number` is `Number(...)`, which converts a bigint, and a primitive that is one, too.
        for (const v of [...convertible, ...values.filter(v => typeof v === 'bigint'), { valueOf: () => 2n }]) {
            assert(Object.is(number(v), Number(v)), String(v))
        }
    },
    // `toPrimitive` keeps a primitive and orders an object's methods by
    // the preferred type, as a template and unary `+` do.
    toPrimitive: () => {
        const o = { valueOf: () => 1, toString: () => 's' }
        assertEq(toPrimitive(o, false), 1)
        assertEq(toPrimitive(o, true), 's')
        assertEq(toPrimitive(o, true), `${o}`)
        assertEq(toPrimitive(1n, false), 1n)
        assertEq(toPrimitive([1, 2], false), '1,2')
        assertEq(toPrimitive(f, false), String(f))
        assertEq(toPrimitive({}, false), '[object Object]')
    },
    // `toNumeric` keeps a bigint, from a primitive or from `valueOf`, and
    // makes anything else a number.
    toNumeric: () => {
        assertEq(toNumeric(1n), 1n)
        assertEq(toNumeric({ valueOf: () => 2n }), 2n)
        assertEq(toNumeric('3'), 3)
        assertEq(toNumeric([4]), 4)
        assert(Number.isNaN(toNumeric({})))
        assert(Number.isNaN(toNumeric(f)))
    },
    // `functionText` passes a function's text through.
    functionText: () => {
        assertEq(functionText('() => 0'), '() => 0')
    },
    // `add` is `+` on every pair that does not mix a bigint with a
    // number: two strings, a string with anything, or two numerics.
    add: () => {
        for (const [x, y] of pairs(operands)) {
            if (!mixed(x, y) || stringy(x) || stringy(y)) {
                assert(Object.is(add(x, y), /** @type {any} */ (x) + y), `${String(x)} + ${String(y)}`)
            }
        }
    },
    // `subtract`, `multiply`, `divide`, `remainder`, `shiftRight`,
    // `bitwiseAnd`, `bitwiseOr`, `bitwiseXor` and `shiftLeft` are
    // `- * / % >> & | ^ <<` on every pair that does not mix a
    // bigint with a number, nor divide a bigint by `0n`, nor shift one
    // left past the size limit.
    arithmetic: () => {
        /** @type {readonly (readonly [(a: unknown, b: unknown) => unknown, (x: any, y: any) => unknown])[]} */
        const ops = [
            [subtract, (x, y) => x - y], [multiply, (x, y) => x * y], [divide, (x, y) => x / y],
            [remainder, (x, y) => x % y], [shiftRight, (x, y) => x >> y], [bitwiseAnd, (x, y) => x & y],
            [bitwiseOr, (x, y) => x | y], [bitwiseXor, (x, y) => x ^ y], [shiftLeft, (x, y) => x << y],
        ]
        for (const [x, y] of pairs(operands)) {
            if (!mixed(x, y)) {
                for (const [op, js] of ops) {
                    if (((op !== divide && op !== remainder) || y !== 0n) && (op !== shiftLeft || typeof y !== 'bigint' || y < 100n)) {
                        assert(Object.is(op(x, y), js(x, y)), `${String(x)} ${String(y)}`)
                    }
                }
            }
        }
    },
    // `exponentiate` is `**` on two bigints below the size limit, by square and multiply at each bit of the exponent,
    // and on two numbers wherever the power is exact: each case the specification fixes, an integral power whose
    // products are exact, a power of two at each exponent from the smallest subnormal to the largest normal, and a
    // square root of a square. Inexact powers throw (in `throw` below).
    exponentiate: () => {
        for (const [x, y] of [[3n, 0n], [0n, 0n], [-2n, 7n], [2n, 64n], [-3n, 40n], [7n, 13n], [1n, 1000n], [-1n, 1001n], [2n, 1n], [5n, 2n]]) {
            assertEq(exponentiate(x, y), x ** y, `${String(x)} ** ${String(y)}`)
        }
        const special = /** @type {const} */ ([0, -0, 1, -1, 2, -2, 0.5, -0.5, Infinity, -Infinity, NaN])
        for (const x of special) {
            for (const y of [0, -0, 1, -1, 2, -2, 3, -3, 0.5, -0.5, 1.5, -1.5, Infinity, -Infinity, NaN]) {
                if (y % 1 === 0 || !Number.isFinite(y) || !Number.isFinite(x) || x === 0 || x === 1 || x < 0) {
                    assert(Object.is(exponentiate(x, y), x ** y), `${String(x)} ** ${String(y)}`)
                }
            }
        }
        for (const [x, y] of [[10, 22], [-3, 3], [4, 0.5], [2.25, 0.5], [1.5, 2], [-1, 2 ** 53 + 2], [7, 18], [0.1, 1], ['3', 2], [true, 5]]) {
            assert(Object.is(exponentiate(x, y), /** @type {any} */ (x) ** /** @type {any} */ (y)), `${String(x)} ** ${String(y)}`)
        }
        let e = -1074
        while (e <= 1023) {
            assert(Object.is(exponentiate(2, e), 2 ** e), `2 ** ${e}`)
            assert(Object.is(exponentiate(-0.5, -e), (-0.5) ** -e), `-0.5 ** ${-e}`)
            e = e + 1
        }
    },
    // `unsignedShiftRight` is `>>>` on every pair of no bigint, and
    // `bitwiseNot` is `~`, a bigint's too.
    bits: () => {
        for (const [x, y] of pairs(operands)) {
            if (typeof x !== 'bigint' && typeof y !== 'bigint') {
                assert(Object.is(unsignedShiftRight(x, y), /** @type {any} */ (x) >>> /** @type {any} */ (y)), `${String(x)} ${String(y)}`)
            }
        }
        for (const x of operands) { assert(Object.is(bitwiseNot(x), ~/** @type {any} */ (x)), String(x)) }
    },
    // `bigInt` is `BigInt` where JavaScript converts: a bigint, a boolean,
    // an integral number at any magnitude, text of each radix; the rest
    // throw NaNVM's errors (in `throw` below).
    bigInt: () => {
        for (const v of [0n, -5n, 2n ** 80n, true, false, 0, -0, 7, -7, 2 ** 51 - 1, 2 ** 51, -(2 ** 53) - 2, 2 ** 70, -(2 ** 1000), Number.MAX_VALUE,
            '', '  ', ' 42 ', '-12', '+7', '0x1F', '0o17', '0b101', '123456789012345678901234567890', [7], [], ['9']]) {
            assertEq(bigInt(v), BigInt(/** @type {any} */ (v)), String(v))
        }
    },
    // `negate` is unary `-`, a bigint's too.
    negate: () => {
        for (const x of operands) { assert(Object.is(negate(x), -/** @type {any} */ (x)), String(x)) }
    },
    // The relations are `< > <= >=` on every pair: strings by units, a
    // bigint against a number or a string, and `NaN` false either way.
    relations: () => {
        /** @type {readonly (readonly [(a: unknown, b: unknown) => boolean, (x: any, y: any) => unknown])[]} */
        const ops = [
            [lessThan, (x, y) => x < y],
            [greaterThan, (x, y) => x > y],
            [lessThanOrEqual, (x, y) => x <= y],
            [greaterThanOrEqual, (x, y) => x >= y],
        ]
        for (const [x, y] of pairs(operands)) {
            for (const [op, js] of ops) { assertEq(op(x, y), js(x, y), `${String(x)} ${String(y)}`) }
        }
    },
    // `get` reads a receiver's own members only, as NaNVM does, on every
    // receiver and key: an index by number or canonical string, `length`,
    // and an object's property, a number key by its string.
    get: () => {
        for (const r of receivers) { for (const k of keys) { assertEq(get(r, k), own(r, k), `${String(r)}[${String(k)}]`) } }
        assertEq(get('ab', 1), 'b')
        assertEq(get('\u{1F600}', 1), '\ude00')
        assertEq(get([10, 20], '1'), 20)
        assertEq(get(f, 'length'), 1)
        assertEq(get({ a: 1 }, 'a'), 1)
        // a prototype member, or a key of another type, is no member
        assertEq(get('ab', 'slice'), undefined)
        assertEq(get(f, 'name'), undefined)
        assertEq(get({ true: 1 }, true), undefined)
    },
    // `call` passes the arguments as they are.
    call: () => {
        assertStructurallySame(call((/** @type {unknown[]} */ ...xs) => xs, [1, 'a']), [1, 'a'])
        assertEq(call(f, ['x']), 'x')
    },
    // `toIterable` is what spread iterates: an array itself, a string's
    // code points, a lone surrogate as itself.
    toIterable: () => {
        assert(toIterable(a) === a)
        for (const v of ['', 'ab', '\u{1F600}x', '\ud83d', 'a\ude00\ud83d\ude00\ud83d']) {
            assertStructurallySame(toIterable(v), [...v])
        }
    },
    // `objectSpread` is what `{ ...v }` copies, for every kind.
    objectSpread: () => {
        for (const v of [...values, 'a\u{1F600}', [1, [2]]]) {
            assertStructurallySame(Object.entries(objectSpread(v)), Object.entries({ .../** @type {object} */ (v) }), String(v))
        }
    },
    // `ToIntegerOrInfinity` truncates toward zero, and `NaN` is `0`.
    toIntegerOrInfinity: () => {
        for (const [x, y] of /** @type {const} */ ([[NaN, 0], [1.9, 1], [-1.9, -1], [Infinity, Infinity], [-Infinity, -Infinity], [-0, 0]])) {
            assertEq(toIntegerOrInfinity(x), y)
        }
    },
    // A value other than `undefined` and `null` passes as it is.
    requireObjectCoercible: () => {
        for (const v of values.filter(v => v !== undefined && v !== null)) { assert(Object.is(requireObjectCoercible(v), v)) }
    },
    // Each method call is JavaScript's for a string or an array, and the
    // call of the receiver's own member for an object.
    methods: () => {
        for (const s of strings) {
            for (const k of keys) {
                const js = s.charCodeAt(/** @type {number} */ (k))
                const r = charCodeAt(s, k)
                assert(r === js || (r !== r && js !== js), `${s}.charCodeAt(${String(k)})`)
                assertEq(at(s, k), s.at(/** @type {number} */ (k)), `${s}.at(${String(k)})`)
            }
        }
        const list = /** @type {const} */ ([10, 'b', null, 30])
        for (const k of [...keys, -4, -5, -0.5, -Infinity]) {
            assertEq(at(list, k), list.at(/** @type {number} */ (k)), `.at(${String(k)})`)
        }
        /** Callbacks of every kind of answer, and one that reads the array it is given. @type {readonly ((x: unknown, i: number, a: unknown) => unknown)[]} */
        const callbacks = [() => true, () => 0, x => x, (_, i) => i % 2, (_, i, a) => a === list && i < 2]
        for (const g of callbacks) {
            assertStructurallySame(filter(list, g), list.filter(g))
            assertEq(every(list, g), list.every(g))
        }
        assertStructurallySame(filter([], f), [])
        assertEq(every([], f), true)
        // an object's own member is called
        const own = /** @type {const} */ ({ charCodeAt: f, at: f, every: f, filter: f })
        assertEq(charCodeAt(own, 'x'), 'x')
        assertEq(at(own, 'y'), 'y')
        assertEq(every(own, 1), 1)
        assertEq(filter(own, 2), 2)
    },
    // Each member function of the specification with a body in L1 is JavaScript's for an array, given the arguments as an array,
    // and the call of the receiver's own member for an object.
    memberFunctions: () => {
        /** @type {readonly unknown[]} */
        const none = []
        /** @type {readonly unknown[]} */
        const list = [10, 'b', null, [30, [40]], [], 'b']
        /** Callbacks of every kind of answer, and one that reads the array it is given. @type {readonly ((x: unknown, i: number, a: unknown) => unknown)[]} */
        const callbacks = [() => true, () => 0, x => x, (_, i) => i % 2, (_, i, a) => a === list && i < 2, x => x === 'b']
        for (const xs of [list, none]) {
            for (const g of callbacks) {
                assertStructurallySame(mapMethod(xs, [g]), xs.map(g))
                assertStructurallySame(flatMapMethod(xs, [g]), xs.flatMap(g))
                assertEq(someMethod(xs, [g]), xs.some(g))
                assertEq(findMethod(xs, [g]), xs.find(g))
                assertEq(findIndexMethod(xs, [g]), xs.findIndex(g))
                assertEq(findLastMethod(xs, [g]), xs.findLast(g))
                assertEq(findLastIndexMethod(xs, [g]), xs.findLastIndex(g))
            }
        }
        /** Folds of every kind of answer. @type {readonly ((s: unknown, x: unknown, i: number, a: unknown) => unknown)[]} */
        const folds = [(s, x) => [s, x], (s, _, i, a) => [s, i, a === list], s => s]
        for (const g of folds) {
            assertStructurallySame(reduceMethod(list, [g]), list.reduce(g))
            assertStructurallySame(reduceRightMethod(list, [g]), list.reduceRight(g))
            for (const xs of [list, none]) {
                for (const initial of [undefined, 0, 'i']) {
                    assertStructurallySame(reduceMethod(xs, [g, initial]), xs.reduce(g, initial))
                    assertStructurallySame(reduceRightMethod(xs, [g, initial]), xs.reduceRight(g, initial))
                }
            }
        }
        // an object's own member is called, with the arguments as passed
        const own = /** @type {const} */ ({ map: all, flatMap: all, some: all, find: all, findIndex: all, findLast: all, findLastIndex: all, reduce: all, reduceRight: all })
        for (const [method, name] of /** @type {const} */ ([
            [mapMethod, 'map'], [flatMapMethod, 'flatMap'], [someMethod, 'some'], [findMethod, 'find'], [findIndexMethod, 'findIndex'],
            [findLastMethod, 'findLast'], [findLastIndexMethod, 'findLastIndex'], [reduceMethod, 'reduce'], [reduceRightMethod, 'reduceRight'],
        ])) {
            assertStructurallySame(method(own, [1, undefined]), [1, undefined], name)
            assertStructurallySame(method(own, []), [], name)
        }
    },
    // The member functions without a callback: arrays and strings, each argument list against JavaScript's.
    readFunctions: () => {
        for (const [method, twin, receivers] of reads) {
            for (const r of receivers) {
                for (const xs of readArgLists) {
                    assertStructurallySame(method(r, xs), twin(r, xs), `${String(r)} ${String(xs)}`)
                }
            }
        }
        // `with` inside the array, from either end
        for (const xs of [[0, 'x'], [-1], [8, 1], [-9], ['1', 2], [-0.5, 3], [NaN, 4]]) {
            const r = /** @type {readonly unknown[]} */ (readArrays[1])
            assertStructurallySame(withMethod(r, xs), r.with(Number(xs[0]), xs[1]))
        }
        // an object's own member is called, with the arguments as passed
        for (const [method] of reads) {
            assertStructurallySame(method(ownReads, [1, undefined]), [1, undefined])
        }
        assertStructurallySame(withMethod(ownReads, []), [])
        assertStructurallySame(toSortedMethod(ownReads, [1, undefined]), [1, undefined])
    },
    // `toSorted`: by strings, by consistent comparisons (an inconsistent one sorts as the engine likes), stable, `undefined` last, against JavaScript's.
    toSorted: () => {
        for (const [a, cs] of /** @type {const} */ ([[[], anyComparisons], [[1], anyComparisons], [[undefined], anyComparisons], [sortMixed, anyComparisons], [sortNumbers, [...anyComparisons, ...numericComparisons]]])) {
            for (const c of cs) {
                assertStructurallySame(toSortedMethod(a, c === undefined ? [] : [c]), a.toSorted(/** @type {any} */ (c)))
                assertStructurallySame(toSortedMethod(a, [c]), a.toSorted(/** @type {any} */ (c)))
            }
        }
        assertStructurallySame(toSortedMethod(sortPairs, [byFirst]), sortPairs.toSorted(byFirst))
        // A lone item is not made a string, as nothing compares it (NaNVM's `a_lone_element_is_not_converted`).
        assertStructurallySame(toSortedMethod([throwingString], []), [throwingString])
        assertStructurallySame(toSortedMethod([undefined, throwingString], []), [throwingString, undefined])
    },
    // The string members that build a string (G5), against JavaScript's, and an object's own member of each called.
    stringBuilds: () => {
        for (const [name, method, twin, argLists] of builds) {
            for (const r of buildStrings) {
                for (const xs of argLists) {
                    assertStructurallySame(method(r, xs), twin(r, xs), `${String(r)} ${String(xs)}`)
                }
            }
            assertStructurallySame(method({ [name]: all }, [1, undefined]), [1, undefined])
        }
        // a replacement function is called with each match, its position and the string
        assertEq(replaceAllMethod('xaxa', ['a', (/** @type {unknown[]} */ ...xs) => `[${xs.join(',')}]`]), 'x[a,1,xaxa]x[a,3,xaxa]')
        // the filler converts only where it pads
        assertEq(padStartMethod('abc', [2, { toString: () => { throw 'filler' } }]), 'abc')
        assertEq(repeatMethod('', [1e9]), '')
        assertEq(error.invalidCount, 'RangeError: Invalid count value')
        assertEq(error.stringTooLong, 'RangeError: Invalid string length')
    },
    // Each throw is JavaScript's, with NaNVM's text.
    // `entry` and `hasEntry` answer what the language's helpers answer: a
    // missing key and a key holding `undefined` both read `undefined`, and
    // only `hasEntry` tells them apart.
    entryHelpers: () => {
        const receivers = /** @type {readonly unknown[]} */ ([
            [], [1, undefined, 'x'], '', 'ab', '\u{1F600}', {}, { a: 1, u: undefined, 0: 2 }, { 1: 'b', a: 2, 0: 'a' },
            0, 1, true, 0n, 1n, f,
        ])
        const keys = /** @type {readonly unknown[]} */ ([
            0, 1, 2, -0, 1.5, -1, '0', '1', '01', '-1', 'a', 'u', 'length', '', [0], { toString: () => 'a' }, true, null, undefined,
        ])
        for (const r of receivers) {
            for (const k of keys) {
                const name = `${String(r)} ${String(k)}`
                assert(structurallySame(l1Entry(r, k), entry(r, k)), name)
                assertEq(l1HasEntry(r, k), hasEntry(r, k), name)
            }
        }
        const held = /** @type {const} */ ({ u: undefined })
        assertEq(l1Entry(held, 'u'), undefined)
        assertEq(l1HasEntry(held, 'u'), true)
        assertEq(l1HasEntry(held, 'v'), false)
    },
    // `inOperator` answers what the common runtime's `in` body answers, and
    // throws its text (in `throw` below) of a value that is not an object,
    // an array or a function.
    inOperator: () => {
        const receivers = /** @type {readonly unknown[]} */ ([[], [1, undefined, 'x'], {}, { a: 1, u: undefined, 0: 2 }, { length: 0 }, f])
        for (const r of receivers) {
            for (const k of ['a', 'u', '0', '1', '2', 'length', '']) {
                assertEq(inOperator(k, r), runtime.in(k, r), `${String(r)} ${k}`)
            }
        }
        assertEq(error.inNotAnObject, 'in: not an object')
    },
    // A map read and set through `refMapRead` and `refMapWrite` answers as the reference map of
    // `fjs/types/ref_map` does, each older map unchanged, as a program's `refMap` calls them.
    refMap: () => {
        /** @type {(root: unknown) => (key: unknown, value?: unknown) => readonly [unknown, unknown]} */
        const mapOf = root => {
            /** @type {(key: unknown, value?: unknown) => readonly [unknown, unknown]} */
            const self = (key, value) => [refMapRead(root, key), value === undefined ? self : mapOf(refMapWrite(root, key, value))]
            return self
        }
        /** @type {readonly unknown[]} */
        let keys = [f]
        // keys of different lengths, whose addresses differ on a JavaScript host, take both children of a node
        for (let i = 0; i < 40; i = i + 1) { keys = [...keys, i % 2 === 0 ? [i, ...i % 4 === 0 ? [0, 0] : []] : { i, ...i % 3 === 0 ? { j: 0 } : {} }] }
        /** @type {readonly unknown[]} */
        const primitives = [undefined, null, true, 0, 'a', 1n]
        const first = mapOf(undefined)
        let ours = first
        /** @type {import('../../../types/ref_map/types.ts').RefMap} */
        let theirs = empty
        /** @type {(m: (key: unknown, value?: unknown) => readonly [unknown, unknown], key: unknown) => unknown} */
        const read = (m, key) => m(key)[0]
        for (let j = 0; j < keys.length; j = j + 1) {
            const key = keys[Number(j)]
            const [mine, next] = ours(key, j)
            const [other, after] = theirs(/** @type {never} */ (key), j)
            assertEq(mine, other)
            ours = /** @type {typeof ours} */ (next)
            theirs = after
            // a key set again keeps its value in the map before
            const [again, sets] = ours(keys[Number(j >> 1)], `${j}`)
            assertEq(again, theirs(/** @type {never} */ (keys[Number(j >> 1)]))[0])
            assertEq(read(/** @type {typeof ours} */ (sets), keys[Number(j >> 1)]), `${j}`)
        }
        for (let j = 0; j < keys.length; j = j + 1) {
            const key = keys[Number(j)]
            assertEq(read(ours, key), j)
            assertEq(read(first, key), undefined)
            assertEq(read(ours, [j]), undefined)
        }
        for (const p of primitives) { assertEq(read(ours, p), undefined) }
        // a read answers the map it reads
        assertEq(ours(f)[1], ours)
    },
    // The statics a program binds answer as JavaScript's own: by `Object.is` for numbers, and by content else.
    statics: () => {
        /** @type {(x: unknown, y: unknown, name: string) => void} */
        const same = (x, y, name) => assert(typeof x === 'number' ? Object.is(x, y) : structurallySame(x, y), name)
        const numbers = /** @type {const} */ ([...convertible.filter(v => typeof v !== 'object' || v === null), 0.5, -0.5, 1.5, -2.5, 2.5, 1e300, -1e-300, 4503599627370495.5, 9007199254740991, 9007199254740992, -9007199254740991])
        for (const v of [...values, ...numbers]) {
            const name = String(v)
            if (v !== undefined && v !== null) {
                same(objectKeys(v), Object.keys(/** @type {object} */ (v)), name)
                same(objectValues(v), Object.values(/** @type {object} */ (v)), name)
                same(objectEntries(v), Object.entries(/** @type {object} */ (v)), name)
            }
            same(numberIsFinite(v), Number.isFinite(v), name)
            same(numberIsNaN(v), Number.isNaN(v), name)
            same(numberIsInteger(v), Number.isInteger(v), name)
            same(numberIsSafeInteger(v), Number.isSafeInteger(v), name)
            if (typeof v !== 'bigint') {
                same(mathAbs(v), Math.abs(/** @type {number} */ (v)), name)
                same(mathTrunc(v), Math.trunc(/** @type {number} */ (v)), name)
                same(mathFloor(v), Math.floor(/** @type {number} */ (v)), name)
                same(mathCeil(v), Math.ceil(/** @type {number} */ (v)), name)
                same(mathSqrt(v), Math.sqrt(/** @type {number} */ (v)), name)
                same(mathClz32(v), Math.clz32(/** @type {number} */ (v)), name)
                for (const w of values) {
                    if (typeof w !== 'bigint') { same(mathImul(v, w), Math.imul(/** @type {number} */ (v), /** @type {number} */ (w)), `${name} ${String(w)}`) }
                }
            }
            for (const w of values) { same(objectIs(v, w), Object.is(v, w), `${name} ${String(w)}`) }
        }
        /** @type {readonly (readonly unknown[])[]} */
        const lists = [[], [1], [NaN, 1], [1, NaN], [0, -0], [-0, 0], [-0], [Infinity, -Infinity, 3], [-1, '2', true], [{ valueOf: () => 4 }, 3]]
        for (const l of lists) {
            const name = l.map(x => String(x)).join()
            same(mathMax(l), Math.max(.../** @type {readonly number[]} */ (l)), name)
            same(mathMin(l), Math.min(.../** @type {readonly number[]} */ (l)), name)
            same(fromCharCode(l), String.fromCharCode(.../** @type {number[]} */ (l)), name)
        }
        same(fromCharCode([0x1_0041, -1, 65.9, 'x']), String.fromCharCode(0x1_0041, -1, 65.9, NaN), 'units')
        const codes = /** @type {const} */ ([[0x61, 0x62], [0xd83d, 0xde00], [0x1_0061], [-0x1_0000 - 1], [65535.9], [0x7fff_ffff * 4 + 3], ...convertible.map(n => [n])])
        for (const c of codes) { same(fromCharCode(c), String.fromCharCode(.../** @type {number[]} */ (c)), 'codes') }
        const receiving = /** @type {const} */ ([[1, undefined, 'x'], '\u{1F600}', { a: 1, u: undefined, 0: 2 }, { 1: 'b', a: 2, 0: 'a' }, 0n, f])
        for (const r of receiving) { same(objectEntries(r), Object.entries(/** @type {object} */ (r)), 'receivers') }
        const pairsOf = /** @type {const} */ ([[], [['a', 1], ['b', 2], ['a', 3]], [[1, 'x'], [-0, 'z']], [{ 0: 'k', 1: 'v' }], [[]], [['k']], [[true, 1], [null, 2], [undefined, 3], [5n, 4], [1.5, 5]]])
        for (const e of pairsOf) { same(objectFromEntries(e), Object.fromEntries(/** @type {never} */ (e)), `${e.length} entries`) }
    },
    // `objectFromEntries` answers what the common runtime's `Object.fromEntries` body answers, and throws its
    // texts (in `throw` below) of a value that is not an array and of an entry that is not an object.
    fromEntriesAsRuntime: () => {
        const fromEntries = /** @type {(v: unknown) => unknown} */ (runtime.static('Object.fromEntries'))
        const inputs = /** @type {readonly unknown[]} */ ([
            [], [['a', 1], ['b', 2], ['a', 3]], [[1, 'x'], [-0, 'z']], [{ 0: 'k', 1: 'v' }], [[]], [['k']],
            [[true, 1], [null, 2], [undefined, 3], [5n, 4], [1.5, 5]],
            [f], [[f, 1]], [[[1, [2, 3]], 'a']], [[{}, 'o']], [[{ toString: () => 'k' }, 1]], [{ 0: 'k' }, { 1: 'v' }],
        ])
        for (const v of inputs) { assert(structurallySame(objectFromEntries(v), fromEntries(v)), String(v)) }
        assertEq(error.fromEntriesNotAnArray, 'Object.fromEntries: not an array')
        assertEq(error.fromEntriesEntry, 'Object.fromEntries: an entry is not an object')
    },
    // `tryFold` answers as the common runtime's body: a stop's result at once, else `complete` of the last state.
    tryFold: () => {
        assertStructurallySame(tryFold(sum, done, [1, 2, 3], 0), ['done', 6])
        assertStructurallySame(tryFold(firstBig, done, [1, 5, 7], 0), ['found', 5, 1])
        assertStructurallySame(tryFold(firstBig, done, [], 9), ['done', 9])
        assertStructurallySame(tryFold(collect, done, 'a\u{1F600}', []), ['done', ['a', '\u{1F600}']])
        // a truthy tag stops, as the runtime's `if` reads it
        assertEq(tryFold(() => [1, 'one'], done, [0], 0), 'one')
    },
    throw: {
        // a callback that is no function, even for an empty array, an empty fold with no initial value, and a receiver with no such member
        mapNoFunction: () => { mapMethod([], [1]) },
        mapNoArgument: () => { mapMethod([1], []) },
        flatMapNoFunction: () => { flatMapMethod([], [null]) },
        someNoFunction: () => { someMethod([], [{}]) },
        findLastNoFunction: () => { findLastMethod([1], ['f']) },
        reduceEmpty: () => { reduceMethod([], [f]) },
        reduceRightEmpty: () => { reduceRightMethod([], [f]) },
        reduceNoFunction: () => { reduceMethod([1], [1, 0]) },
        mapString: () => { mapMethod('ab', [f]) },
        findNumber: () => { findMethod(1, [f]) },
        // `with` outside the array, a string's member of an array, an array's member of a string, and a receiver with no such member
        withPast: () => { withMethod([1], [1, 0]) },
        withBefore: () => { withMethod([1], [-2, 0]) },
        withEmpty: () => { withMethod([], []) },
        startsWithArray: () => { startsWithMethod([], ['a']) },
        joinString: () => { joinMethod('ab', []) },
        includesNumber: () => { includesMethod(1, [1]) },
        sliceNull: () => { sliceMethod(null, []) },
        sliceBigint: () => { sliceMethod([1], [0n]) },
        splitSeparator: () => { splitMethod('a', [throwingString]) },
        splitLimit: () => { splitMethod('a', ['a', { valueOf: () => { throw 'l' } }]) },
        // `repeat` of a negative or infinite count, even of `''`, and a string past NaNVM's longest
        repeatNegative: () => { repeatMethod('', [-1]) },
        // Digits out of range: below and above, and the infinities, even of a number that is not finite where the check comes first.
        toFixedLow: () => { toFixedMethod(1.25, [-1]) },
        toFixedHigh: () => { toFixedMethod(NaN, [101]) },
        toFixedInfinite: () => { toFixedMethod(1.25, [-Infinity]) },
        toExponentialLow: () => { toExponentialMethod(1.25, [-1]) },
        toExponentialHigh: () => { toExponentialMethod(1.25, [Infinity]) },
        toPrecisionLow: () => { toPrecisionMethod(1.25, [0]) },
        toPrecisionHigh: () => { toPrecisionMethod(1.25, [101]) },
        toFixedDigits: () => { toFixedMethod(1, [{ valueOf: () => { throw 'd' } }]) },
        // A radix out of range, of a number and of a bigint, and the receivers that have no `toString`.
        radixLow: () => { toStringMethod(1, [1]) },
        radixHigh: () => { toStringMethod(1n, [37]) },
        radixNullish: () => { toStringMethod(null, []) },
        radixObject: () => { toStringMethod({}, []) },
        repeatInfinite: () => { repeatMethod('a', [Infinity]) },
        repeatLong: () => { repeatMethod('ab', [2_147_483_648]) },
        padLong: () => { padEndMethod('a', [4_294_967_296]) },
        replaceThrows: () => { replaceAllMethod('aa', ['a', () => { throw 'r' }]) },
        splitBigint: () => { splitMethod('a', ['a', 1n]) },
        trimArray: () => { trimMethod([], []) },
        toSortedComparison: () => { toSortedMethod([], [1]) },
        toSortedThrows: () => { toSortedMethod([1, 2], [() => { throw 'c' }]) },
        toSortedStrings: () => { toSortedMethod([throwingString, throwingString], []) },
        entryUndefined: () => { l1Entry(undefined, 'a') },
        refMapKey: () => { refMapWrite(undefined, 1, 'a') },
        objectKeysNull: () => { objectKeys(null) },
        objectValuesUndefined: () => { objectValues(undefined) },
        objectEntriesNull: () => { objectEntries(null) },
        objectFromEntriesNumber: () => { objectFromEntries(1) },
        objectFromEntriesItem: () => { objectFromEntries([1]) },
        objectFromEntriesString: () => { objectFromEntries(['ab']) },
        objectFromEntriesEmptyString: () => { objectFromEntries('') },
        objectFromEntriesObject: () => { objectFromEntries({ 0: ['a', 1] }) },
        objectFromEntriesNull: () => { objectFromEntries([null]) },
        objectFromEntriesObjectKeyThrows: () => { objectFromEntries([[{ toString: () => ({}) }, 1]]) },
        mathMaxBigint: () => { mathMax([1n]) },
        fromCharCodeNotArray: () => { fromCharCode(0x61) },
        fromCharCodeBigInt: () => { fromCharCode([1n]) },
        tryFoldSource: () => { tryFold(f, f, 1, 0) },
        tryFoldStep: () => { tryFold(1, f, [1], 0) },
        entryNull: () => { l1Entry(null, 'a') },
        hasEntryNull: () => { l1HasEntry(null, 'a') },
        entryKey: () => { l1Entry({}, { toString: () => ({}), valueOf: () => ({}) }) },
        // both operands of a string comparison must be strings
        stringEqualsFirst: () => { stringEquals([], []) },
        stringEqualsSecond: () => { stringEquals('', []) },
        stringLessFirst: () => { stringLess([], '') },
        stringLessSecond: () => { stringLess('', [1]) },
        // a nullish receiver has no member, whatever the key
        getUndefined: () => { get(undefined, 'a') },
        getNull: () => { get(null, true) },
        // only a function can be called
        call: () => { call({}, []) },
        // only an array and a string are iterable
        toIterableNumber: () => { toIterable(1) },
        toIterableObject: () => { toIterable({}) },
        // a bigint and a number do not mix
        addMixed: () => { add(1n, 1) },
        subtractMixed: () => { subtract(1, 1n) },
        multiplyMixed: () => { multiply(1n, true) },
        exponentiateMixed: () => { exponentiate(2n, 1) },
        exponentiateNegative: () => { exponentiate(2n, -1n) },
        exponentiateInexact: () => { exponentiate(10, 23) },
        exponentiateFraction: () => { exponentiate(2, 0.5) },
        exponentiateReciprocal: () => { exponentiate(3, -1) },
        exponentiateOverflow: () => { exponentiate(2, 1024) },
        exponentiateUnderflow: () => { exponentiate(2, -1075) },
        divideMixed: () => { divide(null, 1n) },
        remainderMixed: () => { remainder(1n, 1) },
        shiftRightMixed: () => { shiftRight(1, 1n) },
        bitwiseAndMixed: () => { bitwiseAnd(1n, '1') },
        // `in` of a value that is not an object, an array or a function
        inString: () => { inOperator('length', 'ab') },
        inNull: () => { inOperator('a', null) },
        bitwiseOrMixed: () => { bitwiseOr(1, 1n) },
        bitwiseXorMixed: () => { bitwiseXor(1n, 1) },
        shiftLeftMixed: () => { shiftLeft(1n, 1) },
        unsignedShiftRightMixed: () => { unsignedShiftRight(1, 1n) },
        // `BigInt` of a fraction, of text that spells no bigint, of a nullish value
        bigIntFraction: () => { bigInt(1.5) },
        bigIntNaN: () => { bigInt(NaN) },
        bigIntInfinity: () => { bigInt(-Infinity) },
        bigIntText: () => { bigInt('1.5') },
        bigIntSignedHex: () => { bigInt('-0x1') },
        bigIntUndefined: () => { bigInt(undefined) },
        // a bigint has no unsigned right shift
        unsignedShiftRightBigint: () => { unsignedShiftRight(1n, 1n) },
        remainderZero: () => { remainder(1n, 0n) },
        // a bigint divided by zero
        divideZero: () => { divide(1n, 0n) },
        // the left primitive is taken first, and its throw wins
        lessThanLeft: () => { lessThan({ valueOf: () => { throw 'left' } }, {}) },
        // a bigint has no number
        toNumberBigInt: () => { toNumber(1n) },
        toNumberValueOf: () => { toNumber({ valueOf: () => 1n }) },
        // no method answers a primitive
        toStringNoPrimitive: () => { toString({ toString: () => ({}), valueOf: () => [] }) },
        toStringNotFunction: () => { toString({ toString: 1 }) },
        toNumberNoPrimitive: () => { toNumber({ toString: () => ({}) }) },
        // a method's throw passes through
        method: () => { toString({ toString: () => { throw 'x' } }) },
        // a nullish receiver is no object
        requireObjectCoercibleUndefined: () => { requireObjectCoercible(undefined) },
        requireObjectCoercibleNull: () => { requireObjectCoercible(null) },
        // a method call of a nullish receiver reads its member first
        charCodeAtNull: () => { charCodeAt(null, 0) },
        // a receiver without the method has no function to call
        charCodeAtArray: () => { charCodeAt([1], 0) },
        atNumber: () => { at(5, 0) },
        everyString: () => { every('ab', f) },
        filterObject: () => { filter({}, f) },
        // a callback must be a function, even for an empty array
        everyNotFunction: () => { every([], 1) },
        filterNotFunction: () => { filter([], undefined) },
        // a function without text, which only a WASM runtime can hold
        functionText: () => { functionText(undefined) },
    },
}
