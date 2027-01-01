/**
 * Host proof of a program whose bigints are short where they fit
 * ([bigint.md](../../../../doc/sasha-gil/ir/bigint.md), PR 2): a program
 * lowered over L1 with the debug paged heap, whose Any answers L1's bigint
 * rows, on the JavaScript host, which makes a bigint that fits short where it
 * enters. Each row computes on two short operands and falls back to
 * NaNVM's row on a NaNVM operand or a result past NaNVM's limit, and a
 * NaNVM result that fits comes back short. Long bigints of the IR heap,
 * which a program makes of short ones, divide, shift and `&` over limbs
 * (PR 4). An array of the IR heap that holds a bigint crosses with it. The effect is the
 * run on the host's WebAssembly engine, through its imports.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { error } from '../../../wasm/runtime/l1/error/module.f.js'
import { admitHostObjects, dropAdmitted } from '../../host/js/module.mjs'
import { jsTestHost } from '../../host/js/test/module.mjs'
import { loadAdmitting } from '../../l0/host/load.mjs'
import { isShortBigintBits } from '../../runtime/box/module.f.js'
import { irHeapSlot, withIrHeap } from '../../runtime/heap/bracket.mjs'
import { emitB } from '../../runtime/string/short.f.js'
import { emit } from '../../wasm/module.f.js'
import { layoutOf } from '../../wasm/testlib.mjs'
import { lower } from '../module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../testlib.f.js'
import { readL1 } from '../bundle/module.mjs'
import { errorTable } from './module.f.js'
import { readyOf, wasmChecked } from '../../pipeline/module.f.js'

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

const here = (/** @type {string} */ path) => new URL(path, import.meta.url)

/** A program of each bigint operator that Any answers, one that it does not, and an array that holds a bigint. @type {string} */
const text = [
    '/** @type {(a: any, b: any) => any} */',
    'export const add = (a, b) => a + b',
    '/** @type {(a: any, b: any) => any} */',
    'export const sub = (a, b) => a - b',
    '/** @type {(a: any, b: any) => any} */',
    'export const mul = (a, b) => a * b',
    '/** @type {(a: any) => any} */',
    'export const neg = a => -a',
    '/** @type {(a: any, b: any) => any} */',
    'export const eq = (a, b) => a === b',
    '/** @type {(a: any, b: any) => any} */',
    'export const less = (a, b) => a < b',
    '/** @type {(a: any, b: any) => any} */',
    'export const lessText = (a, b) => [a < b + b, b + b < a]',
    '/** @type {(a: any) => any} */',
    'export const num = a => Number(a)',
    '/** @type {(a: any, b: any) => any} */',
    'export const div = (a, b) => a / b',
    '/** @type {(a: any) => any} */',
    'export const wrap = a => [a, a + a]',
    '/** @type {(a: any) => any} */',
    'export const zero = a => a - a',
    '/** @type {() => any} */',
    'export const literalZero = () => 0n',
    '/** @type {() => any} */',
    'export const literalNegZero = () => -0n',
    '/** @type {(a: any) => any} */',
    'export const convert = a => BigInt(a)',
    '/** @type {(a: any, b: any) => any} */',
    'export const xor = (a, b) => a ^ b',
    '/** @type {(a: any) => any} */',
    'export const not = a => ~a',
    '/** @type {(a: any, b: any, c: any) => any} */',
    'export const mul3 = (a, b, c) => a * b * c',
    '/** @type {(a: any, b: any) => any} */',
    'export const squares = (a, b) => { const x = a * a; const y = b * b; return [x === y, x < y, y < x, -x, x - y, y - x, x + -y, x * y, x / y, x ? 1 : 0] }',
    '/** @type {(a: any, k: any) => any} */',
    'export const power = (a, k) => k === 0 ? 1n : a * power(a, k - 1)',
    '/** @type {(a: any, b: any) => any} */',
    'export const rem = (a, b) => a % b',
    // Long IR ÷0 / %0 inside one export: the product must not cross first
    // (an exported long becomes NaNVM via make_bigint, which is Native's path).
    '/** @type {(a: any) => any} */',
    'export const longDiv0 = a => (a * a) / 0n',
    '/** @type {(a: any) => any} */',
    'export const longRem0 = a => (a * a) % 0n',
    '/** @type {(a: any, b: any) => any} */',
    'export const shr = (a, b) => a >> b',
    '/** @type {(k: bigint) => boolean} */',
    'export const shlFits = k => (1n >> k) > 0n',
    '/** @type {(j: bigint, k: bigint) => boolean} */',
    'export const mulFits = (j, k) => ((1n >> j) * (1n >> k)) > 0n',
    '/** @type {(a: any, b: any) => any} */',
    'export const band = (a, b) => a & b',
    '/** @type {(a: any, b: any) => any} */',
    'export const orXor = (a, b) => [a | b, a ^ b]',
    '/** @type {(a: any, b: any) => any} */',
    'export const bits = (a, b) => [a | b, a ^ b, ~a, a << b, a >> -b]',
    '/** @type {(u: any, a: any, b: any, c: any, d: any) => any} */',
    'export const mk = (u, a, b, c, d) => ((a * u + b) * u + c) * u + d',
    '/** A power of `u` of the IR: `1n` is a literal, which is NaNVM\'s. @type {(u: any, k: any) => any} */',
    'export const lift = (u, k) => k === 0 ? u / u : u * lift(u, k - 1)',
    '/** Literals of each size, each made in the IR of its decimal text. @type {() => any} */',
    'export const lits = () => [0n, 7n, -12n, 999999999999999n, -1000000000000000n, 2251799813685247n, -2251799813685248n, 18446744073709551616n, 123456789012345678901234567890n, -1000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001n, 340282366920938463463374607431768211455n]',
    '/** @type {() => any} */',
    'export const litOps = () => { const x = lits(); return [x[8] * x[9] - x[10], x[7] / x[3], String(x[9]), Number(x[8])] }',
    '/** @type {(u: any, a: any, b: any, c: any, d: any, k: any) => any} */',
    'export const strs = (u, a, b, c, d, k) => { const x = mk(u, a, b, c, d) * lift(u, k); return [String(x), String(-x), `${x}`] }',
    '/** @type {(a: any) => any} */',
    'export const str = a => [String(a), String(a + a - a)]',
    '/** The text of `a` in a radix, and whether it is the string `t`. @type {(a: any, r: any, t: any) => any} */',
    'export const radix = (a, r, t) => { const s = a.toString(r); return [s, s === t] }',
    '/** @type {(u: any, a: any, b: any, c: any, d: any, k: any) => any} */',
    'export const nums = (u, a, b, c, d, k) => { const x = mk(u, a, b, c, d) * lift(u, k); return [Number(x), Number(-x)] }',
    '/** @type {(u: any, a: any, b: any, c: any, d: any, e: any, f: any, g: any, h: any, s: any) => any} */',
    'export const ops = (u, a, b, c, d, e, f, g, h, s) => { const x = mk(u, a, b, c, d); const y = mk(u, e, f, g, h); return [x / y, x % y, -x / y, x % -y, -x % y, y / x, y % x, x >> s, -x >> s, x >> -s, -x >> -s, x & y, -x & y, x & -y, -x & -y, x | y, -x | y, x | -y, -x | -y, x ^ y, -x ^ y, x ^ -y, -x ^ -y, ~x, ~-y, x << s, -y << s] }',
].join('\n')

/** A program's text, lowered over L1 with the debug paged heap and its containers in the IR heap, and compiled. @type {(text: string) => WebAssembly.Module} */
const compiledOf = text => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(readL1())
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, debug: true })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(program))))))
}

/** The program. */
const compiled = compiledOf(text)

/**
 * The instance of `module` on a JavaScript host, its `init` run: the host,
 * its exports, and what `init` threw, if it threw.
 *
 * @type {(module: WebAssembly.Module) => { h: import('../../l0/host/types.ts').Counting, exports: WebAssembly.Exports, threw: unknown }}
 */
const started = module => {
    const { data, scratch, entries } = layoutOf(module)
    const irHeap = irHeapSlot()
    const h = withIrHeap(jsTestHost([], data, entries, emitB, scratch), irHeap.bracket)
    const { exports } = new WebAssembly.Instance(module, {
        'fjs:host': h.imports,
    })
    assert(irHeap.bind(exports, k => `heap.${k}`))
    h.bind?.(exports)
    try {
        /** @type {() => void} */ (exports.init)()
        return { h, exports, threw: undefined }
    } catch {
        assert(h.has_thrown() !== 0)
        const t = h.thrown()
        const threw = h.take(t)
        h.imports.drop(t)
        return { h, exports, threw }
    }
}

/** The largest magnitude of a short bigint. @type {bigint} */
const most = 2n ** 51n - 1n

/** A bigint past the short range. @type {bigint} */
const long = 2n ** 60n

/** A long bigint of four 32-bit limbs, the most significant first. @type {(a: bigint, b: bigint, c: bigint, d: bigint) => bigint} */
const mk = (a, b, c, d) => ((a * 2n ** 32n + b) * 2n ** 32n + c) * 2n ** 32n + d

/** Limbs where a division or a shift turns: zero, one, the halves' edges and all ones. */
const edge = /** @type {const} */ ([0n, 1n, 3n, 0x7FFF_FFFFn, 0x8000_0000n, 0x8000_0001n, 0xFFFF_FFFEn, 0xFFFF_FFFFn])

/**
 * `count` limbs of a fixed sequence after `seed`, a linear congruence modulo
 * 2^31 in exact integers, each an edge limb where a middle bit of its state is
 * clear; the low bits of such a state repeat in a short cycle, so they choose nothing.
 *
 * @type {(seed: bigint, count: number) => readonly bigint[]}
 */
const limbs = (seed, count) => {
    const next = (seed * 1_103_515_245n + 12_345n) % 0x8000_0000n
    const mid = next >> 16n
    const limb = mid % 2n === 0n ? edge[Number((mid >> 1n) % 8n)] : next * 2n + (mid >> 1n) % 2n
    return count === 0 ? [] : [limb, ...limbs(next, count - 1)]
}

/** The limbs of the random cases of `ops`, eight a case. */
const random = limbs(12_345n, 960)

/** The limbs of the random cases of the conversions, four a case. */
const converted = limbs(54_321n, 280)

/** What `ops` answers in JavaScript. @type {(xs: readonly bigint[]) => readonly bigint[]} */
const ops = ([a, b, c, d, e, f, g, h, s]) => {
    const x = mk(a, b, c, d)
    const y = mk(e, f, g, h)
    return [x / y, x % y, -x / y, x % -y, -x % y, y / x, y % x, x >> s, -x >> s, x >> -s, -x >> -s, x & y, -x & y, x & -y, -x & -y, x | y, -x | y, x | -y, -x | -y, x ^ y, -x ^ y, x ^ -y, -x ^ -y, ~x, ~-y, x << s, -y << s]
}

/**
 * The host's `values` admitted into the program's IR heap for one call, as
 * the loader admits a program's (D9, no-Rust 7e5): their boxes, and what
 * gives each back once.
 *
 * @type {(exports: WebAssembly.Exports, h: import('../../l0/host/types.ts').Counting, values: readonly unknown[]) => readonly [readonly bigint[], () => void]}
 */
const admitted = (exports, h, values) => {
    const a = admitHostObjects(exports, h.own, values, { drop: h.imports.drop, memory: h.imports.memory })
    return [a.map(x => x.box), () => { for (const x of a) { dropAdmitted(exports, h.imports.drop, x) } }]
}

export const proof = /** @type {const} */ ({
    // A literal whose bound of limbs passes NaNVM's limit is read in the IR too, into one limb more than the limit at
    // most (Codex P2 on #4553): one whose value fits is a bigint of the IR that the rows take, and one past the limit
    // throws NaNVM's `RangeError`, as NaNVM checks the result.
    longLiteral: () => {
        const ones = '1'.repeat(314_000)
        const fits = started(compiledOf(`export const f = () => [Number(${ones}n), ${ones}n % 1000n, ${ones}n > 0n]`))
        assertEq(fits.threw, undefined)
        const r = /** @type {() => bigint} */ (fits.exports.f)()
        const got = /** @type {readonly unknown[]} */ (fits.h.take(r))
        assertEq(got[0], Infinity)
        assertEq(got[1], 111n)
        assertEq(got[2], true)
        fits.h.imports.drop(r)
        const past = started(compiledOf(`export const f = () => 1${'0'.repeat(315_700)}n > 0n`))
        assertEq(past.threw, undefined)
        /** @type {unknown} */
        let threw
        try { /** @type {() => bigint} */ (past.exports.f)() } catch {
            assert(past.h.has_thrown() !== 0)
            const t = past.h.thrown()
            threw = past.h.take(t)
            past.h.imports.drop(t)
        }
        assertEq(threw, error.bigintTooLarge)
    },
    // The decoder cannot distinguish the two zero words. Pin the representation before it reads the answer.
    canonicalWords: () => {
        const { h, exports, threw } = started(compiled)
        assertEq(threw, undefined)
        h.keep()
        /** The specified word, independently of the production codec. @type {(v: bigint) => bigint} */
        const word = v => v < 0n ? 0xFFF0_0000_0000_0001n | (-v << 1n) : 0x7FF0_0000_0000_0001n | (v << 1n)
        for (const v of [0n, -0n, 1n, -1n, most, -most]) {
            const b = h.own(v)
            assertEq(BigInt.asUintN(64, b), word(v))
            h.imports.drop(b)
            const [boxes, release] = admitted(exports, h, [v])
            assertEq(BigInt.asUintN(64, boxes[0]), word(v))
            release()
        }
        for (const v of [most + 1n, -most - 1n]) {
            const b = h.own(v)
            assert((b & 0x7FF0_0000_0000_0001n) !== 0x7FF0_0000_0000_0001n)
            h.imports.drop(b)
            const [boxes, release] = admitted(exports, h, [v])
            assert((boxes[0] & 0x7FF0_0000_0000_0001n) !== 0x7FF0_0000_0000_0001n)
            assertEq(h.take(boxes[0]), v)
            release()
        }
        /** @type {readonly (readonly [string, readonly unknown[], bigint])[]} */
        const cases = [
            ['literalZero', [], 0n], ['literalNegZero', [], 0n],
            ['convert', [-0], 0n], ['convert', [' -0 '], 0n], ['convert', ['0x0'], 0n],
            ['convert', ['1'], 1n], ['convert', ['-1'], -1n],
            ['convert', [String(most)], most], ['convert', [String(-most)], -most],
            ['add', [-3n, 3n], 0n], ['sub', [-1n, -1n], 0n],
            ['mul', [0n, -4n], 0n], ['mul', [-4n, 0n], 0n], ['neg', [0n], 0n],
            ['div', [-1n, 3n], 0n], ['rem', [-6n, 3n], 0n],
            ['shr', [1n, 80n], 0n], ['band', [-1n, 0n], 0n],
            ['xor', [-5n, -5n], 0n], ['not', [-1n], 0n],
            ['add', [long, -long], 0n], ['sub', [-long, -long], 0n],
            ['div', [-long, long * 2n], 0n], ['rem', [-long, long], 0n],
            ['mul3', [most, most, 0n], 0n],
            ['sub', [long + 1n, long], 1n], ['sub', [-long - 1n, -long], -1n],
            ['sub', [most + 1n, 1n], most], ['add', [-most - 1n, 1n], -most],
        ]
        for (const [name, args, v] of cases) {
            const f = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])
            const [boxes, release] = admitted(exports, h, args)
            const r = f(...boxes)
            release()
            assertEq(`${name}(${args.join(',')}): ${BigInt.asUintN(64, r).toString(16)}`,
                `${name}(${args.join(',')}): ${word(v).toString(16)}`)
            assertEq(h.take(r), v)
            h.imports.drop(r)
        }
        assertEq(JSON.stringify(h.live()), '[]')
    },
    // Each export answers what JavaScript answers, of short and of long operands, and leaves nothing behind.
    run: () => {
        const { data, scratch, entries } = layoutOf(compiled)
        const irHeap = irHeapSlot()
        const h = withIrHeap(jsTestHost([], data, entries, emitB, scratch), irHeap.bracket)
        const { exports } = new WebAssembly.Instance(compiled, {
            'fjs:host': h.imports,
        })
        assert(irHeap.bind(exports, k => `heap.${k}`))
        h.bind?.(exports)
        const init = /** @type {() => void} */ (exports.init)
        init()
        h.keep()
        /** The value that the export `name` answers for `args`, read by the host, its owner dropped. @type {(name: string, ...args: readonly unknown[]) => unknown} */
        const run = (name, ...args) => {
            const f = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])
            const [boxes, release] = admitted(exports, h, args)
            const r = f(...boxes)
            release()
            const got = h.take(r)
            h.imports.drop(r)
            return got
        }
        // the host makes a bigint that fits short, and one past the range in a cell
        const [s, l] = [h.own(5n), h.own(long)]
        assert(isShortBigintBits(s) && !isShortBigintBits(l))
        assertEq(h.read(s), 5n)
        h.imports.drop(l)
        // a short export stays the IR short box (never-cross): no `make_bigint` at the result
        {
            const f = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports.add)
            const [a, b] = [h.own(2n), h.own(3n)]
            const r = f(a, b)
            h.imports.drop(a)
            h.imports.drop(b)
            assert(isShortBigintBits(r))
            assertEq(h.take(r), 5n)
            h.imports.drop(r)
        }
        // short operands, and a sum of opposite signs, either larger, and zero, which is positive
        assertEq(run('add', 2n, 3n), 5n)
        assertEq(run('add', -2n, 3n), 1n)
        assertEq(run('add', 2n, -3n), -1n)
        assertEq(run('add', -3n, 3n), 0n)
        assertEq(run('sub', 2n, 3n), -1n)
        assertEq(run('sub', -2n, -3n), 1n)
        assertEq(run('mul', -3n, 4n), -12n)
        assertEq(run('mul', 0n, -4n), 0n)
        assertEq(run('neg', 7n), -7n)
        assertEq(run('neg', 0n), 0n)
        assertEq(run('eq', 7n, 7n), true)
        assertEq(run('eq', 7n, -7n), false)
        assertEq(run('less', -2n, 1n), true)
        assertEq(run('less', 1n, -2n), false)
        assertEq(run('less', 1n, 2n), true)
        // a string operand of the IR heap, made by a concatenation, crosses into NaNVM's row
        assertEq(JSON.stringify(run('lessText', 1n, '12')), '[true,false]')
        assertEq(JSON.stringify(run('lessText', 2000n, '12')), '[false,true]')
        assertEq(run('less', -1n, -2n), false)
        assertEq(run('less', -2n, -1n), true)
        assertEq(run('num', -9n), -9)
        assertEq(run('num', most), Number(most))
        // past the short range: a sum, a product of a factor past 2^26 and one that overflows, and long operands
        assertEq(run('add', most, 1n), most + 1n)
        assertEq(run('sub', -most, 1n), -most - 1n)
        assertEq(run('mul', 2n ** 30n, 2n ** 30n), 2n ** 60n)
        assertEq(run('mul', 2n ** 26n - 1n, 2n ** 26n - 1n), (2n ** 26n - 1n) ** 2n)
        assertEq(run('add', long, 1n), long + 1n)
        assertEq(run('neg', long), -long)
        assertEq(run('eq', long, long), true)
        assertEq(run('eq', long, 1n), false)
        assertEq(run('less', 1n, long), true)
        assertEq(run('less', long, 1), false)
        assertEq(run('less', 1n, 'x'), false)
        assertEq(run('num', long), Number(long))
        // the text in each radix: about the digits' ends, of a short box and of a long string, of a limb and of a word,
        // and of enough limbs that the chunks of radix 24, the shortest, outnumber them by the most
        for (let r = 2; r <= 36; r += 1) {
            const q = BigInt(r)
            for (const a of [0n, 1n, q - 1n, q, q * q - 1n, q * q, q ** 7n, 2n ** 32n - 1n, 2n ** 32n, most, most + 1n, 2n ** 64n - 1n, 2n ** 64n, q ** 40n - 1n, q ** 40n, 2n ** 3000n / 7n]) {
                for (const x of [a, -a]) {
                    const t = x.toString(r)
                    assertEq(JSON.stringify(run('radix', x, r, t)), JSON.stringify([t, true]))
                }
            }
        }
        // a bigint against a number, exactly, and against a string that `StringToBigInt` reads, in the IR with no
        // Native row (no-Rust 7d4): each order of each pair is JavaScript's
        assertEq(WebAssembly.Module.imports(compiled).filter(i => i.name === 'bigintLess').length, 0)
        /** @type {readonly bigint[]} */
        const orderBigints = [0n, 1n, -1n, most, most + 1n, -most - 1n, 2n ** 52n + 1n, 2n ** 53n, 2n ** 64n, 2n ** 64n + 1n, -(2n ** 64n), 3n * 2n ** 1023n, long, -long]
        /** @type {readonly number[]} */
        const orderNumbers = [0, -0, 1, 1.5, -1.5, 2 ** 51, 2 ** 51 + 0.5, -(2 ** 51) - 0.5, 2 ** 52, 2 ** 53, 2 ** 64, -(2 ** 64), 2 ** 70, Number.MAX_VALUE, Infinity, -Infinity, NaN, 5e-324, -5e-324]
        /** @type {readonly string[]} */
        const orderTexts = ['', ' ', '12', ' 3 ', '\u3000-7\uFEFF', '\t+5\n', '0x10', '0X1f', '0o17', '0b101', '-0x10', '-', '+', '1.5', 'x', '1e3', '0x', '0b2', '00012', '18446744073709551616', '-18446744073709551617', '0xFFFFFFFFFFFFFFFFFFFF', '\u0085 1']
        for (const b of orderBigints) {
            for (const v of [...orderNumbers, ...orderTexts]) {
                assertEq(`${b} ${JSON.stringify(v)} ${run('less', b, v)} ${run('less', v, b)}`, `${b} ${JSON.stringify(v)} ${b < /** @type {any} */ (v)} ${/** @type {any} */ (v) < b}`)
            }
        }
        // a NaNVM result that fits comes back short: of no word, of one word, and of two
        assertEq(run('sub', long, long), 0n)
        assertEq(run('sub', long + 5n, long), 5n)
        assertEq(run('sub', -long - 5n, -long), -5n)
        assertEq(run('sub', 2n ** 64n + 1n, 2n ** 64n), 1n)
        assertEq(run('add', long, 0n), long)
        // division, remainder, shifts and `&` of short operands, each sign, and of a host's long one through NaNVM
        for (const [a, b] of /** @type {readonly (readonly [bigint, bigint])[]} */ ([[7n, 2n], [-7n, 2n], [7n, -2n], [-7n, -2n], [0n, 5n], [most, 3n], [-most, most], [1n, most]])) {
            assertEq(run('div', a, b), a / b)
            assertEq(run('rem', a, b), a % b)
        }
        assertEq(run('div', long, 2n), long / 2n)
        assertEq(run('rem', long + 5n, 3n), (long + 5n) % 3n)
        for (const a of [0n, 1n, -1n, 5n, -5n, most, -most, 6n, -6n]) {
            for (const k of [0n, 1n, 2n, 31n, 51n, 52n, 60n, -1n, -3n, -50n, -51n, -60n, -100n, 2n ** 60n]) {
                assertEq(run('shr', a, k), a >> k)
            }
        }
        // two limbs at a time: magnitudes of one limb to nine, of odd and even counts, against each other, and shifts
        // by whole limbs, by bits and by both
        const lengths = Array.from({ length: 10 }, (_, c) => limbs(BigInt(c) + 77n, c).reduce((x, y) => x * 2n ** 32n + y, 1n))
        for (const a of lengths) {
            for (const b of lengths) { assertEq(run('band', a, b), a & b) }
            for (const k of [0n, 1n, 31n, 32n, 33n, 63n, 64n, 65n, 96n, 127n, 200n]) {
                assertEq(String(run('bits', a, k)), String([a | k, a ^ k, ~a, a << k, a >> -k]))
                assertEq(run('shr', a, k), a >> k)
                assertEq(run('shr', -a, k), -a >> k)
                for (const b of lengths) { assertEq(String(run('orXor', a, b << k)), String([a | (b << k), a ^ (b << k)])) }
            }
        }
        for (const a of [0n, 1n, -1n, 6n, -6n, most, -most, 2n ** 50n, -(2n ** 50n)]) {
            for (const b of [0n, 1n, -1n, 3n, -3n, most, -most, -(2n ** 50n)]) {
                assertEq(run('band', a, b), a & b)
            }
        }
        // `|`, `^`, `~` and `<<` of short operands, each sign, across the short range's edges
        for (const a of [0n, 1n, -1n, 6n, -6n, most, -most, 2n ** 50n, -(2n ** 50n)]) {
            for (const b of [0n, 1n, 3n, 31n, 52n, 60n]) {
                assertEq(JSON.stringify(run('bits', a, b), (_, v) => typeof v === 'bigint' ? `${v}n` : v), JSON.stringify([a | b, a ^ b, ~a, a << b, a >> -b], (_, v) => typeof v === 'bigint' ? `${v}n` : v))
            }
        }
        // a negative amount past the limit is NaNVM's RangeError, but of 0
        assertEq(run('shr', 0n, -(2n ** 60n)), 0n)
        // and of 0 by a short amount past the limit, too
        assertEq(run('shr', 0n, -(2n ** 21n)), 0n)
        // an array that holds a short bigint crosses with its NaNVM copy
        const w = /** @type {readonly unknown[]} */ (run('wrap', -3n))
        assertEq(w[0], -3n)
        assertEq(w[1], -6n)
        assertEq(run('zero', -most), 0n)
        // long bigints of the IR heap: a product of short ones past the range, then of a long one and a short one
        assertEq(run('mul3', most, most, -most), -(most ** 3n))
        assertEq(run('mul3', 2n ** 40n, 2n ** 40n, 2n ** 40n), 2n ** 120n)
        assertEq(run('mul3', 2n ** 40n, 2n ** 40n, 0n), 0n)
        /** What `squares` answers in JavaScript. @type {(a: bigint, b: bigint) => readonly unknown[]} */
        const squares = (a, b) => { const x = a * a; const y = b * b; return [x === y, x < y, y < x, -x, x - y, y - x, x + -y, x * y, x / y, x ? 1 : 0] }
        for (const [a, b] of [[most, most], [most, -most + 1n], [2n ** 40n, 2n ** 41n], [-(2n ** 50n), 2n ** 33n], [2n ** 32n - 1n, 2n ** 32n], [0n, 2n ** 33n]]) {
            assertEq(JSON.stringify(run('squares', a, b), (_, v) => typeof v === 'bigint' ? `${v}n` : v), JSON.stringify(squares(a, b), (_, v) => typeof v === 'bigint' ? `${v}n` : v))
        }
        // many limbs, each with a carry: a power of a number of all ones in each limb
        for (const [a, k] of /** @type {readonly (readonly [bigint, number])[]} */ ([[2n ** 32n - 1n, 20], [-(2n ** 51n - 1n), 13], [3n, 200]])) {
            assertEq(run('power', a, k), a ** BigInt(k))
        }
        // long bigints of the IR heap of up to four limbs, made of short ones (a literal is still NaNVM's, and so is
        // a product of one): edge limbs, an estimate that the next limb corrects, one that it
        // corrects twice, one that the multiply and subtract adds back (2^64 by 2^64 + 1), and pseudo-random limbs
        /** @type {readonly (readonly bigint[])[]} */
        const cases = [
            [0n, 1n, 0n, 0n, 0n, 1n, 0n, 1n, 5n],
            [0xFFFF_FFFFn, 0xFFFF_FFFFn, 0xFFFF_FFFFn, 0xFFFF_FFFFn, 0n, 0xFFFF_FFFFn, 0xFFFF_FFFFn, 0xFFFF_FFFFn, 64n],
            [0x8000_0000n, 0n, 0n, 0n, 0n, 0x8000_0000n, 0n, 1n, 33n],
            [0n, 0n, 1n, 0n, 0n, 0n, 0n, 7n, 31n],
            [0n, 0n, 0n, 2n, 0n, 0n, 0n, 3n, 0n],
            // a long dividend by one limb, and an estimate that the next limb corrects twice
            [1n, 0n, 0n, 0n, 0n, 0n, 0n, 7n, 3n],
            [0x863D_D200n, 0x313E_1A00n, 0xE377_0000n, 0x719A_D600n, 0n, 0n, 0x4BAC_B400n, 0x73C3_1B00n, 40n],
            ...Array.from({ length: 120 }, (_, k) => {
                const xs = random.slice(k * 8, k * 8 + 8).map((x, i) => i === 4 && k % 3 === 0 ? 0n : x)
                // each of no limb is replaced by 1, since each divides the other: a zero divisor throws NaNVM's RangeError
                const x = xs[0] + xs[1] + xs[2] + xs[3] === 0n ? [0n, 0n, 0n, 1n] : xs.slice(0, 4)
                const y = xs[4] + xs[5] + xs[6] + xs[7] === 0n ? [0n, 0n, 0n, 1n] : xs.slice(4)
                return [...x, ...y, BigInt(k % 70)]
            }),
        ]
        for (const xs of cases) {
            assertEq(JSON.stringify(run('ops', 2n ** 32n, ...xs), (_, v) => typeof v === 'bigint' ? `${v}n` : v), JSON.stringify(ops(xs), (_, v) => typeof v === 'bigint' ? `${v}n` : v))
        }
        // a quotient of one limb is read from the top bits of both operands, and any other is divided limb by limb: up to
        // 17 limbs by as many or one fewer, a dividend one below, at and one above a multiple of the divisor, a divisor
        // past the dividend by its top limb and by a lower one, and each pair the other way round
        const wide = limbs(777n, 2000)
        for (const c of [2, 3, 4, 5, 8, 9, 16, 17]) {
            for (const k of [0, 1, 2, 3, 4]) {
                /** `count` limbs of `wide` as one bigint, its top limb never 0. @type {(from: number, count: number) => bigint} */
                const at = (from, count) => wide.slice(from, from + count).reduce((x, y) => x * 2n ** 32n + y, 1n + wide[from + count] / 2n)
                const b = at(k * 20 + c, c - 1)
                const q = [1n, 2n, 7n, 2n ** 31n + 1n, 2n ** 32n - 1n][k]
                for (const a of [at(k * 20 + c + 500, c - 1), at(k * 20 + c + 900, c), b * q - 1n, b * q, b * q + 1n, b + 1n, b * 2n ** 32n]) {
                    for (const [x, y] of [[a, b], [b, a], [-a, b], [a, -b]]) {
                        assertEq(run('div', x, y), x / y)
                        assertEq(run('rem', x, y), x % y)
                        assertEq(run('sub', x, y), x - y)
                        assertEq(run('mul', x, y), x * y)
                    }
                }
            }
        }
        // the nearest number to a long bigint: a tie to even each way, one that a lower bit or limb breaks, a carry into
        // one more bit, the largest number and the rounding past it, a number past it, and pseudo-random limbs
        /** @type {(xs: readonly bigint[], k: number) => readonly number[]} */
        const nums = ([a, b, c, d], k) => { const x = mk(a, b, c, d) * 2n ** (32n * BigInt(k)); return [Number(x), Number(-x)] }
        /** The limbs of `x`, highest first. @type {(x: bigint) => readonly bigint[]} */
        const limbsOf = x => [x >> 96n, (x >> 64n) & 0xFFFF_FFFFn, (x >> 32n) & 0xFFFF_FFFFn, x & 0xFFFF_FFFFn]
        const numCases = /** @type {readonly (readonly [bigint, number])[]} */ ([
            [2n ** 51n, 0], [2n ** 53n + 1n, 0], [2n ** 53n + 3n, 0], [(2n ** 53n + 1n) * 2n ** 32n + 1n, 0], [(2n ** 53n + 1n) * 2n ** 32n, 0],
            [2n ** 54n - 1n, 0], [2n ** 64n - 1n, 0], [2n ** 64n + 2n ** 11n, 0], [2n ** 64n + 2n ** 11n + 1n, 0], [2n ** 96n + 1n, 1],
            [(2n ** 53n - 1n) * 2n ** 11n, 30], [(2n ** 53n - 1n) * 2n ** 11n + 2n ** 10n - 1n, 30], [(2n ** 53n - 1n) * 2n ** 11n + 2n ** 10n, 30],
            [(2n ** 54n - 1n) * 2n ** 10n, 30], [(2n ** 53n - 1n) * 2n ** 12n, 30], [1n, 32], [3n, 3],
            [2n ** 63n + 2n ** 10n + 1n, 0], [(2n ** 53n + 1n) * 2n ** 74n + 1n, 0], [(2n ** 53n + 1n) * 2n ** 74n, 0],
            ...Array.from({ length: 40 }, (_, k) => /** @type {const} */ ([mk(converted[k * 4] | 1n, converted[k * 4 + 1], converted[k * 4 + 2], converted[k * 4 + 3]), k % 5])),
        ])
        for (const [x, k] of numCases) {
            const xs = limbsOf(x)
            assertEq(String(run('nums', 2n ** 32n, ...xs, k)), String(nums(xs, k)))
        }
        // the text of a bigint: of short ones of each length, and long ones of each count of chunks, with zero chunks
        for (const x of [0n, 7n, -7n, 42n, -42n, 100n, -999n, 123_456_789n, 1_000_000_000n, -1_234_567_890_123n, 2n ** 51n - 1n, -(2n ** 51n - 1n)]) {
            assertEq(JSON.stringify(run('str', x)), JSON.stringify([String(x), String(x)]))
        }
        for (const [x, k] of /** @type {readonly (readonly [bigint, number])[]} */ ([[2n ** 51n, 0], [10n ** 18n, 0], [10n ** 27n + 1n, 0], [2n ** 128n - 1n, 0], [1n, 40], [10n ** 30n, 3],
            ...Array.from({ length: 30 }, (_, k) => /** @type {const} */ ([mk(converted[160 + k * 4], converted[161 + k * 4], converted[162 + k * 4], converted[163 + k * 4]) | 1n, k % 7]))])) {
            const xs = limbsOf(x)
            const y = x * 2n ** (32n * BigInt(k))
            assertEq(JSON.stringify(run('strs', 2n ** 32n, ...xs, k)), JSON.stringify([String(y), String(-y), String(y)]))
        }
        // literals, made of their text: short ones, the edges of the short range, and long ones
        /** @type {readonly bigint[]} */
        const lits = [0n, 7n, -12n, 999999999999999n, -1000000000000000n, 2251799813685247n, -2251799813685248n, 18446744073709551616n, 123456789012345678901234567890n, -1000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001n, 340282366920938463463374607431768211455n]
        assertEq(JSON.stringify(run('lits'), (_, v) => typeof v === 'bigint' ? `${v}n` : v), JSON.stringify(lits, (_, v) => typeof v === 'bigint' ? `${v}n` : v))
        assertEq(JSON.stringify(run('litOps'), (_, v) => typeof v === 'bigint' ? `${v}n` : v),
            JSON.stringify([lits[8] * lits[9] - lits[10], lits[7] / lits[3], String(lits[9]), Number(lits[8])], (_, v) => typeof v === 'bigint' ? `${v}n` : v))
        assertEq(JSON.stringify(h.live()), '[]')
    },
    // A program's long bigints admitted at entry (no-Rust 7e5, D9): the host writes their limbs into the IR heap
    // and reads a long result's limbs in place, so no `Words` or `BigInt` import is called; one past NaNVM's limit
    // is refused at admission (D5), and one at it is admitted and read back.
    admittedAtEntry: () => {
        // the host's imports that read or make a host's bigint refuse every call, so nothing is kept apart from the
        // instance (fjs/AGENTS.md §3.1)
        /** @type {readonly string[]} */
        const bigintImports = ['make_bigint', 'sign', 'read_words', 'scratch', 'length']
        /** @type {(values: readonly unknown[], l: import('../../wasm/layout/types.ts').Layout) => import('../../l0/host/types.ts').Counting} */
        const recording = (values, l) => {
            const h = jsTestHost(values, l.data, l.entries, emitB, l.scratch)
            const imports = Object.fromEntries(Object.entries(h.imports).map(([k, f]) => [k,
                bigintImports.includes(k) ? () => { throw `called ${k}` } : f]))
            return { ...h, imports: /** @type {typeof h.imports} */ (/** @type {unknown} */ (imports)) }
        }
        /** @type {readonly bigint[]} */
        const longs = [2n ** 100n + 5n, -(2n ** 70n), 2n ** 64n]
        const { exports, host: h, first, release } = loadAdmitting(recording)(compiled, longs)
        const answer = (/** @type {bigint} */ r) => { const v = h.take(r); h.imports.drop(r); return v }
        const add = /** @type {(a: bigint, b: bigint) => bigint} */ (exports.add)
        const neg = /** @type {(a: bigint) => bigint} */ (exports.neg)
        assertEq(answer(add(first[0], first[1])), longs[0] + longs[1])
        assertEq(answer(neg(first[2])), -longs[2])
        release()
        // NaNVM's limit is `2^14` words, `0x8000` limbs: the largest magnitude is admitted, one more bit is refused
        const most = 2n ** (32n * 0x8000n) - 1n
        const atMost = loadAdmitting(recording)(compiled, [most])
        const negMost = /** @type {(a: bigint) => bigint} */ (atMost.exports.neg)(atMost.first[0])
        assertEq(atMost.host.take(negMost), -most)
        atMost.host.imports.drop(negMost)
        atMost.release()
        /** @type {unknown} */
        let refused = null
        try { loadAdmitting(recording)(compiled, [most + 1n]) } catch (e) { refused = e }
        assertEq(refused, error.bigintTooLarge)
    },
    // A host's long bigint is admitted at entry, and every row misuses one that is not the IR's (no-Rust 7e5): an add
    // of admitted operands calls no Native row, and one of the host's own cell traps.
    hostAdmit: () => {
        const { data, scratch, entries } = layoutOf(compiled)
        const irHeap = irHeapSlot()
        const h = withIrHeap(jsTestHost([], data, entries, emitB, scratch), irHeap.bracket)
        // no `fjs:l1-native` row is offered, so a module that imported a bigint row would not instantiate
        const { exports } = new WebAssembly.Instance(compiled, {
            'fjs:host': h.imports,
        })
        assert(irHeap.bind(exports, k => `heap.${k}`))
        h.bind?.(exports)
        const init = /** @type {() => void} */ (exports.init)
        init()
        h.keep()
        const add = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports.add)
        for (const [p, q] of /** @type {readonly (readonly [bigint, bigint])[]} */ ([[long, 1n], [long, long]])) {
            const [[x, y], release] = admitted(exports, h, [p, q])
            const r = add(x, y)
            release()
            assertEq(h.take(r), p + q)
            h.imports.drop(r)
        }
        // a long bigint that the host keeps as its own cell (`made`; `own` admits one since Codex's P2 on #4554) is
        // refused: no row reads a bigint of the host's
        const cell = /** @type {(v: unknown) => bigint} */ (h.made)(long)
        /** @type {unknown} */
        let trapped = null
        try { add(cell, cell) } catch (e) { trapped = e }
        h.imports.drop(cell)
        assert(trapped instanceof WebAssembly.RuntimeError)
        h.recover()
        h.keep()
        // Past NaNVM's limit of 2^14 words, a bigint is refused as NaNVM refuses one (no-Rust 7c3, D5): a host's at
        // its admission, and a result where it is past the limit, not where a bound of it is; no row calls Native
        /** @type {(name: string, ...xs: readonly bigint[]) => unknown} */
        const outcome = (name, ...xs) => {
            const f = /** @type {(...ys: readonly bigint[]) => bigint} */ (exports[name])
            /** @type {readonly [readonly bigint[], () => void]} */
            let admission
            try { admission = admitted(exports, h, xs) } catch (e) { return `threw ${e}` }
            const [boxes, release] = admission
            /** @type {unknown} */
            let got
            try {
                const r = f(...boxes)
                release()
                got = h.take(r)
                h.imports.drop(r)
            } catch {
                release()
                assert(h.has_thrown() !== 0)
                const t = h.thrown()
                got = `threw ${h.take(t)}`
                h.imports.drop(t)
                h.recover()
            }
            h.keep()
            return got
        }
        const huge = 1n << (0x4000n * 64n)
        assertEq(outcome('neg', huge), `threw ${error.bigintTooLarge}`)
        assertEq(outcome('eq', huge, 1n), `threw ${error.bigintTooLarge}`)
        // 2^(2^20 - 1) is 2^14 words, and 2^(2^20) one bit more
        assertEq(outcome('shlFits', -(2n ** 20n - 1n)), true)
        assertEq(outcome('shlFits', -(2n ** 20n)), `threw ${error.bigintTooLarge}`)
        assertEq(outcome('shlFits', -(2n ** 60n)), `threw ${error.bigintTooLarge}`)
        // a product of 2^14 limbs and one of 2^14 + 1, a bound one limb past the limit, is checked: within it here
        assertEq(outcome('mulFits', -(2n ** 19n - 1n), -(2n ** 19n)), true)
        // a bound exactly one limb past the limit whose result is past it too: the check of the result throws
        assertEq(outcome('mulFits', -(2n ** 19n - 1n), -(2n ** 19n + 1n)), `threw ${error.bigintTooLarge}`)
        // 0 shifted to the left by a short amount past the limit is 0
        assertEq(outcome('shr', 0n, -(2n ** 21n)), 0n)
        assertEq(outcome('mulFits', -(2n ** 19n), -(2n ** 19n)), `threw ${error.bigintTooLarge}`)
        assertEq(JSON.stringify(h.live()), '[]')
    },
    // Zero divisor: IR short and IR-long÷0 throw RangeError without Native.
    div0: () => {
        const { data, scratch, entries } = layoutOf(compiled)
        const irHeap = irHeapSlot()
        const h = withIrHeap(jsTestHost([], data, entries, emitB, scratch), irHeap.bracket)
        // no `fjs:l1-native` row is offered, so a throw that the IR reads as its own `divisionByZero` came from no
        // native call
        const { exports } = new WebAssembly.Instance(compiled, {
            'fjs:host': h.imports,
        })
        assert(irHeap.bind(exports, k => `heap.${k}`))
        h.bind?.(exports)
        const init = /** @type {() => void} */ (exports.init)
        init()
        h.keep()
        /** @type {(name: string, a: bigint, b: bigint) => void} */
        const expectDiv0 = (name, a, b) => {
            const f = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])
            const [x, y] = [h.own(a), h.own(b)]
            let threw = false
            try { f(x, y) } catch { threw = true }
            h.imports.drop(x)
            h.imports.drop(y)
            assert(threw)
            assert(h.has_thrown() !== 0)
            const t = h.thrown()
            assertEq(h.take(t), error.divisionByZero)
            h.imports.drop(t)
            h.recover()
            h.keep()
        }
        expectDiv0('div', 1n, 0n)
        expectDiv0('rem', -7n, 0n)
        // Long IR dividend ÷0 / %0: keep the product inside one export so it
        // stays an IR bigint (exporting it would cross via make_bigint).
        /** @type {(name: string) => void} */
        const expectLongDiv0 = name => {
            const f = /** @type {(a: bigint) => bigint} */ (exports[name])
            const x = h.own(most)
            let threw = false
            try { f(x) } catch { threw = true }
            h.imports.drop(x)
            assert(threw)
            assert(h.has_thrown() !== 0)
            const t = h.thrown()
            assertEq(h.take(t), error.divisionByZero)
            h.imports.drop(t)
            h.recover()
            h.keep()
        }
        expectLongDiv0('longDiv0')
        expectLongDiv0('longRem0')
        // After recovering from both long failures, the next cancellation still returns canonical raw zero.
        const [x, y] = [h.own(-1n), h.own(1n)]
        const r = /** @type {(x: bigint, y: bigint) => bigint} */ (exports.add)(x, y)
        h.imports.drop(x)
        h.imports.drop(y)
        assertEq(BigInt.asUintN(64, r), 0x7FF0_0000_0000_0001n)
        h.imports.drop(r)
        assertEq(JSON.stringify(h.live()), '[]')
    },
})
