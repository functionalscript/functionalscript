/**
 * Host proof of the number rows on the host's WebAssembly engine. Remainder
 * and bit rows need no heap: compile them alone, export each as
 * `(f64, f64) -> f64`, and check written expected values (JavaScript's
 * `%`, `>>`, and `&` on the same inputs). Integer `numberToString` needs
 * Heap / Memory / Native meeting on the host: run it on Any's module that
 * holds arrays, read the result's units, and check written `String(n)`
 * expectations. `stringToNumber` uses the same host and checks written
 * `Number(s)` expectations. Compiling IR to WebAssembly and running it on
 * the host's engine is the effect for now
 * ([host proofs for effects only](../../../../todo/host-proofs-for-effects-only.md#engine-runs)).
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { emit } from '../../wasm/module.f.js'
import { hostOf } from '../../wasm/testlib.mjs'
import { irHeapSlot, withIrHeap } from '../heap/bracket.mjs'
import { checkedPaged } from '../heap/module.f.js'
import { withHeap as strings } from '../string/heap.f.js'
import { isIrStringBits } from '../box/module.f.js'
import { pack } from '../string/short.f.js'
import { checkedWithArrays } from '../containers/stock.f.js'
import { rep } from '../string/rep.f.js'
import { aloneRows, functionsOf, heapNames } from './module.f.js'
import { readyOf, wasmChecked } from '../../pipeline/module.f.js'

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

/** A module that holds only the heap-free number rows. */
const alone = {
    imports: [],
    functions: functionsOf(rep)().filter(([k]) => !heapNames.includes(k)),
    exports: aloneRows,
}

/** A module's WebAssembly module, after the lifetime pass, compiled once. @type {(m: import('../../types.ts').Module) => WebAssembly.Module} */
const compile = m => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(m))))))

const compiled = compile(alone)
const debugHeap = compile(checkedPaged)
const debugArrays = compile(checkedWithArrays)
const stringModule = compile(strings)

/**
 * Written `%` cases: each expected value is JavaScript's `%` of the same
 * inputs, fixed in the proof (including signed zeros and NaN).
 *
 * @type {readonly (readonly [number, number, number])[]}
 */
const remCases = [
    [4, 3, 1],
    [10, 3, 1],
    [5.5, 2, 1.5],
    [-7, 2, -1],
    [7, -2, 1],
    [-7, -2, -1],
    [1, 0, NaN],
    [-1, 0, NaN],
    [1, -0, NaN],
    [0, 1, 0],
    [-0, 1, -0],
    [-0, -1, -0],
    [Infinity, 1, NaN],
    [-Infinity, 2, NaN],
    [1, Infinity, 1],
    [-3, -Infinity, -3],
    [NaN, 1, NaN],
    [1, NaN, NaN],
    [NaN, NaN, NaN],
    [1e-320, 1e-320, 0],
    [1e-320, 1.1e-320, 1e-320],
    [Number.MAX_VALUE, 1.5, 0.5],
    [Number.MAX_VALUE, Number.MAX_VALUE, 0],
    [Math.PI, Math.E, 0.423310825130748],
    [0.3, 0.1, 0.09999999999999998],
    [-0.3, 0.1, -0.09999999999999998],
    [0.3, -0.1, 0.09999999999999998],
    [2 ** 60, 3, 1],
    [2 ** 100, Math.PI, 1.951681027687492],
    [-(2 ** 100), Math.PI, -1.951681027687492],
    [1e-310, 1e-312, 1.53e-322],
    [1e308, 1e-308, 3.498445546245627e-309],
]

/**
 * Written `>>` cases.
 *
 * @type {readonly (readonly [number, number, number])[]}
 */
const shrCases = [
    [-9, 1, -5],
    [4294967304, 33, 4],
    [NaN, 1, 0],
    [Infinity, 1, 0],
    [-Infinity, 2, 0],
    [6, 1, 3],
    [-7, 2, -2],
    [2 ** 31, 1, -1073741824],
    [-(2 ** 31), 1, -1073741824],
    [2 ** 32 - 1, 0, -1],
    [3.9, 1, 1],
    [-3.9, 1, -2],
    [1.9, Infinity, 1],
]

/**
 * Written `&` cases.
 *
 * @type {readonly (readonly [number, number, number])[]}
 */
const andCases = [
    [12, 10, 8],
    [-1, 4294967301, 5],
    [1.9, Infinity, 0],
    [6, 3, 2],
    [NaN, 1, 0],
    [2 ** 31, 2 ** 31, -2147483648],
    [-42, -1, -42],
]

/**
 * Written integer `String(n)` cases: safe integers and the float /
 * non-finite cases that keep Native (still answered through the same
 * export).
 *
 * @type {readonly (readonly [number, string])[]}
 */
const toStringCases = [
    [0, '0'],
    [-0, '0'],
    [1, '1'],
    [-1, '-1'],
    [9, '9'],
    [10, '10'],
    [-10, '-10'],
    [99, '99'],
    [100, '100'],
    [-123, '-123'],
    [1_000_000_000, '1000000000'],
    [1_000_000_000_000, '1000000000000'],
    [9_007_199_254_740_991, '9007199254740991'],
    [-(2 ** 53), '-9007199254740992'],
    [2 ** 53, '9007199254740992'],
    // The general formatter also handles integers beyond the fast path.
    [2 ** 54, '18014398509481984'],
    [1.5, '1.5'],
    [Number.MIN_VALUE, '5e-324'],
    [Number.MAX_VALUE, '1.7976931348623157e+308'],
    [-1e-7, '-1e-7'],
    [1e-6, '0.000001'],
    [1e20, '100000000000000000000'],
    [1e21, '1e+21'],
    [Math.PI, '3.141592653589793'],
    [2 ** -1022, '2.2250738585072014e-308'],
    [NaN, 'NaN'],
    [Infinity, 'Infinity'],
    [-Infinity, '-Infinity'],
]

/** The short box of a text of at most seven units. @type {(text: string) => bigint} */
const short = text => BigInt.asIntN(64, assertOk(pack(Array.from({ length: text.length }, (_, k) => text.charCodeAt(k)))))

/**
 * Written `Number(s)` cases for decimal, radix and invalid inputs.
 *
 * @type {readonly (readonly [string, number])[]}
 */
const toNumberCases = [
    ['', 0],
    ['   ', 0],
    ['0', 0],
    ['-0', -0],
    ['42', 42],
    ['-7', -7],
    ['+9', 9],
    ['999999999999999', 999999999999999],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['+Infinity', Infinity],
    ['1.5', 1.5],
    ['0x10', 16],
    ['1e3', 1000],
    ['-', NaN],
    ['abc', NaN],
    ['.5', 0.5],
    ['1.', 1],
    ['-.5e+2', -50],
    ['+0xff', NaN],
    ['0x', NaN],
    ['0o77', 63],
    ['0B101', 5],
    ['0b12', NaN],
    ['0b1' + '0'.repeat(1024), Infinity],
    ['0x' + 'f'.repeat(300) + 'z', NaN],
    ['0x' + 'f'.repeat(255) + '800', Infinity],
    ['2.2250738585072014e-308', 2 ** -1022],
    ['2.225073858507201e-308', 2 ** -1022 - Number.MIN_VALUE],
    ['0x20000000000001', 9_007_199_254_740_992],
    ['0x20000000000003', 9_007_199_254_740_996],
    ['1e', NaN],
    ['.e3', NaN],
    ['1.e-', NaN],
    ['1.2.3', NaN],
    ['-0e9999999999999', -0],
    ['-1e-9999999999999', -0],
    ['1.7976931348623157e308', Number.MAX_VALUE],
    ['1.7976931348623159e308', Infinity],
    ['2.4703282292062327e-324', 0],
    ['2.4703282292062328e-324', Number.MIN_VALUE],
    ['1.00000000000000011102230246251565404236316680908203125', 1],
    ['1.00000000000000011102230246251565404236316680908203125' + '0'.repeat(800) + '1', 1.0000000000000002],
    ['1' + '0'.repeat(900) + 'e-900', 1],
    // The midpoint above 2^53, and its neighbors past the 19th digit.
    ['9007199254740993', 9_007_199_254_740_992],
    ['9007199254740993.0000000000000000001', 9_007_199_254_740_994],
    ['9007199254740992.9999999999999999999', 9_007_199_254_740_992],
    ['9007199254740995', 9_007_199_254_740_996],
]

/**
 * Arrays + string heap + IR heap for `numberToString` / `stringToNumber`.
 *
 * @type {() => {
 *   readonly numberToString: (n: number) => bigint
 *   readonly stringToNumber: (s: bigint) => number
 *   readonly textOf: (x: bigint) => string
 *   readonly stringOf: (text: string) => bigint
 *   readonly forget: (x: bigint) => number
 * }}
 */
const loadHeapRows = () => {
    const raw = hostOf([])
    const { memory } = raw.imports
    const heap = new WebAssembly.Instance(debugHeap, { 'fjs:l0': { memory } }).exports
    const init = /** @type {() => void} */ (heap.init)
    init()
    const irHeap = irHeapSlot()
    irHeap.bind(heap, k => k)
    const h = withIrHeap(raw, irHeap.bracket)
    const stringInst = new WebAssembly.Instance(stringModule, { 'fjs:l0': h.imports, 'fjs:ir/heap': heap }).exports
    const host = /** @type {Record<string, (...args: readonly bigint[]) => unknown>} */ (/** @type {unknown} */ (h.imports))
    /** @type {(name: string) => (...args: readonly bigint[]) => unknown} */
    const viaStrings = name => (...args) => isIrStringBits(args[0])
        ? /** @type {(...args: readonly bigint[]) => unknown} */ (stringInst[name])(...args)
        : host[name](...args)
    const imports = /** @type {const} */ ({
        'fjs:l0': { ...h.imports, length: viaStrings('length'), unit: viaStrings('unit'), concat: stringInst.concat },
        'fjs:ir/heap': heap,
    })
    const a = /** @type {{
        readonly numberToString: (n: number) => bigint
        readonly stringToNumber: (s: bigint) => number
        readonly forget: (v: bigint) => number
    }} */ (/** @type {unknown} */ (new WebAssembly.Instance(debugArrays, imports).exports))
    const concat = /** @type {(x: bigint, y: bigint) => bigint} */ (stringInst.concat)
    const length = /** @type {(x: bigint) => number} */ (stringInst.length)
    const unit = /** @type {(x: bigint, i: number) => number} */ (stringInst.unit)
    /** @type {(x: bigint) => string} */
    const textOf = x => String.fromCharCode(...Array.from({ length: length(x) }, (_, k) => unit(x, k)))
    /**
     * A string of the IR: short when ≤7 units, otherwise concat of short
     * chunks on the string heap (short packing refuses longer text).
     *
     * @type {(text: string) => bigint}
     */
    const stringOf = text => {
        if (text.length <= 7) { return short(text) }
        let acc = short(text.slice(0, 7))
        for (let i = 7; i < text.length; i += 7) {
            const next = short(text.slice(i, i + 7))
            const joined = concat(acc, next)
            a.forget(acc)
            a.forget(next)
            acc = joined
        }
        return acc
    }
    h.keep()
    return { numberToString: a.numberToString, stringToNumber: a.stringToNumber, textOf, stringOf, forget: a.forget }
}

export const proof = {
    // Remainder matches the written JavaScript expectations.
    remainder: () => {
        const { exports } = new WebAssembly.Instance(compiled, {})
        const rem = /** @type {(a: number, b: number) => number} */ (exports.numberRemainder)
        assert(typeof rem === 'function')
        for (const [a, b, want] of remCases) {
            assertEq(Object.is(rem(a, b), want), true)
        }
    },
    // `>>` matches the written JavaScript expectations.
    shiftRight: () => {
        const { exports } = new WebAssembly.Instance(compiled, {})
        const shr = /** @type {(a: number, b: number) => number} */ (exports.numberShiftRight)
        assert(typeof shr === 'function')
        for (const [a, b, want] of shrCases) {
            assertEq(Object.is(shr(a, b), want), true)
        }
    },
    // `&` matches the written JavaScript expectations.
    bitwiseAnd: () => {
        const { exports } = new WebAssembly.Instance(compiled, {})
        const and = /** @type {(a: number, b: number) => number} */ (exports.numberAnd)
        assert(typeof and === 'function')
        for (const [a, b, want] of andCases) {
            assertEq(Object.is(and(a, b), want), true)
        }
    },
    // `%` and the bit rows answer what JavaScript does on every pair of a set
    // of edge operands: fractions, negatives, NaN, infinities, both sides of 2^32.
    bitRows: () => {
        const { exports } = new WebAssembly.Instance(compiled, {})
        /** @type {readonly number[]} */
        const operands = [0, -0, 1, -1, 1.9, -1.9, 5, 31, 32, 33, -33, 2 ** 31, 2 ** 31 - 1, -(2 ** 31), 2 ** 32 - 1, 2 ** 32, 2 ** 32 + 5, -(2 ** 32) - 3, 2 ** 53, 2 ** 53 - 1, -(2 ** 53) + 1, 2 ** 53 + 2, -(2 ** 32) * 5, 2 ** 40 + 0.5, -(2 ** 52) - 0.5, 0.5, -0.5, 5e-324, 65_521, 0x100_0000, -7, 1e300, NaN, Infinity, -Infinity]
        /** @type {readonly (readonly [string, (a: number, b: number) => number])[]} */
        const ops = [['numberRemainder', (a, b) => a % b], ['numberShiftRight', (a, b) => a >> b], ['numberAnd', (a, b) => a & b], ['numberOr', (a, b) => a | b], ['numberXor', (a, b) => a ^ b], ['numberShiftLeft', (a, b) => a << b], ['numberUnsignedShiftRight', (a, b) => a >>> b]]
        for (const [name, js] of ops) {
            const f = /** @type {(a: number, b: number) => number} */ (exports[name])
            assert(typeof f === 'function')
            for (const a of operands) {
                for (const b of operands) {
                    assert(Object.is(f(a, b), js(a, b)), `${name}(${a}, ${b})`)
                }
            }
        }
    },
    // `numberSqrt` is `Math.sqrt`, bit for bit.
    sqrt: () => {
        const { exports } = new WebAssembly.Instance(compiled, {})
        const f = /** @type {(a: number) => number} */ (exports.numberSqrt)
        for (const a of [0, -0, 1, 2, 0.5, 1e-310, 2 ** 1023, -1, NaN, Infinity, -Infinity, 1 / 3]) { assert(Object.is(f(a), Math.sqrt(a)), `${a}`) }
    },
    // Integer `numberToString` matches written `String(n)` expectations.
    toString: () => {
        const { numberToString, textOf, forget } = loadHeapRows()
        assert(typeof numberToString === 'function')
        for (let e = -1074; e <= 1023; e++) {
            const x = 2 ** e * (1 + (e * e % 997) / 997)
            const value = numberToString(x)
            assertEq(textOf(value), String(x))
            forget(value)
        }
        for (const [n, want] of toStringCases) {
            const box = numberToString(n)
            assertEq(textOf(box), want)
            forget(box)
        }
    },
    // `stringToNumber` matches written `Number(s)` expectations.
    toNumber: () => {
        const { stringToNumber, stringOf, forget } = loadHeapRows()
        assert(typeof stringToNumber === 'function')
        // Include both sides of the normal/subnormal boundary and the
        // shortest spellings of numbers with widely separated exponents.
        for (let e = -1074; e <= 1023; e += 17) {
            const x = 2 ** e * (1 + (e * e % 997) / 997)
            const box = stringOf(String(x))
            assertEq(stringToNumber(box), x)
            forget(box)
        }
        // Every power of ten that the parser scales by, and the ends of the 19 digits
        // that it scales, with more digits after them and without.
        for (let e = -345; e <= 310; e++) {
            for (const digits of ['1', '9999999999999999999', '99999999999999999999', '10000000000000000001']) {
                const text = `${digits}e${e}`
                const box = stringOf(text)
                assert(Object.is(stringToNumber(box), Number(text)), text)
                forget(box)
            }
        }
        for (const [text, want] of toNumberCases) {
            const box = stringOf(text)
            assert(Object.is(stringToNumber(box), want), text)
            forget(box)
        }
    },
}
