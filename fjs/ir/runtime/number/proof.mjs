/**
 * Host proof of `%` through the IR's `numberRemainder` row: a program
 * lowered over L1 with the debug paged heap, whose Any answers the row, on
 * the counting host. Each case agrees with JavaScript's `%`. The effect is
 * the run on the host's WebAssembly engine.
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
import { irHeapSlot, withIrHeap } from '../heap/bracket.mjs'
import { emitB } from '../string/short.f.js'
import { emit } from '../../wasm/module.f.js'
import { layoutOf } from '../../wasm/testlib.mjs'
import { lower } from '../../from_fast/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../../from_fast/testlib.f.js'
import { errorTable } from '../../from_fast/link/module.f.js'

const here = (/** @type {string} */ path) => new URL(path, import.meta.url)

/** A program that only calls `%`, so the linked Any must answer `numberRemainder`. */
const text = [
    '/** @type {(a: number, b: number) => number} */',
    'export const rem = (a, b) => a % b',
].join('\n')

const compiled = (() => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/module.f.js'), 'utf8')))
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, debug: true })(fast, imports))
    assert(program.functions.some(([k]) => k === 'any.numberRemainder'))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(program))))))))
})()

/** Fixed edge cases: specials, signs, subnormals, huge quotients. */
const edges = /** @type {const} */ ([
    [5.5, 2], [-7, 2], [7, -2], [-7, -2],
    [1, 0], [-1, 0], [1, -0], [0, 1], [-0, 1], [-0, -1],
    [Infinity, 1], [-Infinity, 2], [1, Infinity], [-3, -Infinity],
    [NaN, 1], [1, NaN], [NaN, NaN],
    [1e-320, 1e-320], [1e-320, 1.1e-320],
    [Number.MAX_VALUE, 1.5], [Number.MAX_VALUE, Number.MAX_VALUE],
    [Math.PI, Math.E], [0.3, 0.1], [-0.3, 0.1], [0.3, -0.1],
    [2 ** 60, 3], [2 ** 100, Math.PI], [-(2 ** 100), Math.PI],
    [1e-310, 1e-312], [1e308, 1e-308],
])

export const proof = {
    // Every case agrees with JavaScript's `%`, including signed zeros.
    againstJs: () => {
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
        const rem = /** @type {(a: number, b: number) => number} */ (exports.rem)
        for (const [a, b] of edges) {
            assertEq(Object.is(rem(a, b), a % b), true)
        }
        // random finite pairs
        for (let i = 0; i < 400; i++) {
            const a = (Math.random() * 2 - 1) * Math.pow(2, (Math.random() - 0.5) * 2000)
            const b = (Math.random() * 2 - 1) * Math.pow(2, (Math.random() - 0.5) * 2000)
            if (!Number.isFinite(a) || !Number.isFinite(b)) { continue }
            assertEq(Object.is(rem(a, b), a % b), true)
        }
    },
}
