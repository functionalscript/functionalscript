/**
 * Host proof of a program whose bigints are short where they fit
 * ([bigint.md](../../../../doc/sasha-gil/ir/bigint.md), PR 2): a program
 * lowered over L1 with the debug paged heap, whose Any answers L1's bigint
 * rows, on the counting host, which makes a bigint that fits short where it
 * enters. Each row computes on two short operands and falls back to
 * NaNVM's row on a long operand or a result past the short range, and a
 * NaNVM result that fits comes back short. A row that Any does not answer,
 * `bigintDivide`, gets each short operand crossed into NaNVM, and so does an
 * array of the IR heap that holds one where it crosses. The effect is the
 * run on the host's WebAssembly engine, through its imports.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { check } from '../../check/module.f.js'
import { counting } from '../../l0/host/count/module.mjs'
import { lifetime } from '../../lifetime/module.f.js'
import { host as nativeHost } from '../../native/host/module.mjs'
import { isShortBigintBits } from '../../runtime/box/module.f.js'
import { irHeapSlot, withIrHeap } from '../../runtime/heap/bracket.mjs'
import { emitB } from '../../runtime/string/short.f.js'
import { emit } from '../../wasm/module.f.js'
import { layoutOf } from '../../wasm/testlib.mjs'
import { lower } from '../module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../testlib.f.js'
import { errorTable } from './module.f.js'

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
    '/** @type {(a: any, b: any, c: any) => any} */',
    'export const mul3 = (a, b, c) => a * b * c',
    '/** @type {(a: any, b: any) => any} */',
    'export const squares = (a, b) => { const x = a * a; const y = b * b; return [x === y, x < y, y < x, -x, x - y, y - x, x + -y, x * y, x / y, x ? 1 : 0] }',
    '/** @type {(a: any, k: any) => any} */',
    'export const power = (a, k) => k === 0 ? 1n : a * power(a, k - 1)',
].join('\n')

/** The program, lowered over L1 with the debug paged heap and its containers in the IR heap, and compiled. */
const compiled = (() => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/module.f.js'), 'utf8')))
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, debug: true })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(program))))))))
})()

/** The largest magnitude of a short bigint. @type {bigint} */
const most = 2n ** 51n - 1n

/** A bigint past the short range. @type {bigint} */
const long = 2n ** 60n

export const proof = /** @type {const} */ ({
    // Each export answers what JavaScript answers, of short and of long operands, and leaves nothing behind.
    run: () => {
        const { data, entries } = layoutOf(compiled)
        const irHeap = irHeapSlot()
        const h = withIrHeap(counting([], data, entries, emitB), irHeap.bracket)
        const { exports } = new WebAssembly.Instance(compiled, {
            'fjs:l0': h.imports,
            'fjs:l1-native': nativeHost(h.read, h.made ?? h.own, h.fail),
        })
        assert(irHeap.bind(exports, k => `heap.${k}`))
        const init = /** @type {() => void} */ (exports.init)
        init()
        h.keep()
        /** The value that the export `name` answers for `args`, read by the host, its owner dropped. @type {(name: string, ...args: readonly unknown[]) => unknown} */
        const run = (name, ...args) => {
            const f = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])
            const owned = args.map(h.own)
            const r = f(...owned)
            owned.forEach(h.imports.drop)
            const got = h.read(r)
            h.imports.drop(r)
            return got
        }
        // the host makes a bigint that fits short, and one past the range in a cell
        const [s, l] = [h.own(5n), h.own(long)]
        assert(isShortBigintBits(s) && !isShortBigintBits(l))
        assertEq(h.read(s), 5n)
        h.imports.drop(l)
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
        // a NaNVM result that fits comes back short: of no word, of one word, and of two
        assertEq(run('sub', long, long), 0n)
        assertEq(run('sub', long + 5n, long), 5n)
        assertEq(run('sub', -long - 5n, -long), -5n)
        assertEq(run('sub', 2n ** 64n + 1n, 2n ** 64n), 1n)
        assertEq(run('add', long, 0n), long)
        // a row that Any does not answer takes each short operand crossed into NaNVM
        assertEq(run('div', 7n, 2n), 3n)
        assertEq(run('div', long, 2n), long / 2n)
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
        assertEq(JSON.stringify(h.live()), '[]')
    },
})
