import { assert, assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import {
    call, get, objectSpread, toIterable,
    at, charCodeAt, entry as l1Entry, every, filter, hasEntry as l1HasEntry, inOperator, refMapRead, refMapWrite, requireObjectCoercible,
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

/** `Math.SQRT2`, which a FunctionalScript module does not name. @type {number} */
const sqrt2 = 1.4142135623730951

/** fdlibm's log2 halves a significand from here on. @type {number} */
const halving = 1 + 0x6A09C / 0x10_0000

/** Inputs around a power of two `x`: it, the next number up, the last below `2 * x`, and around the halving point. @type {(x: number) => readonly number[]} */
const around = x => [x, x * (1 + 2 ** -52), x * (2 - 2 ** -52), x * 1.5, x * halving, x * (halving - 2 ** -52), x * sqrt2]

/** That two numbers are the same, `NaN` and the sign of `0` too. @type {(x: number, y: number, name: string) => void} */
const sameBits = (x, y, name) => assert(Object.is(x, y), name)

export const proof = {
    // Math.log2 bit for bit with Node 26's (fdlibm): each binade's edges, near `1` and `sqrt(2)`, subnormals.
    log2: () => {
        let x = 2 ** -1074
        while (x < Infinity) {
            for (const y of around(x)) { sameBits(mathLog2(y), Math.log2(y), String(y)) }
            x = x * 2 ** 7
        }
        let d = 1
        while (d > 2 ** -60) {
            for (const y of [1 + d, 1 - d / 2, sqrt2 + d, sqrt2 - d, 3 + d, 10 + d, 1000003 * d]) { sameBits(mathLog2(y), Math.log2(y), String(y)) }
            d = d / 3
        }
        for (const y of [0, -0, -1, Infinity, -Infinity, NaN, 1, 2, 0.5, 5e-324, 1.7976931348623157e308]) { sameBits(mathLog2(y), Math.log2(y), String(y)) }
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
                same(mathLog2(v), Math.log2(/** @type {number} */ (v)), name)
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
