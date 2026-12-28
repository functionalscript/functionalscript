/**
 * Host proof of the literals that are longer than a row of
 * [the object and array literals](./module.f.js): a program that makes such,
 * over L1 with the debug paged heap, whose `check` traps on a freed block,
 * answers each item in its place, and where an item of a later row throws,
 * the builder that is left behind is freed by the recount of the host's
 * `recover`, and the program goes on. The effect is the run on the host's
 * WebAssembly engine, through its imports.
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { jsTestHost } from '../../host/js/test/module.mjs'
import { readyOf, wasmChecked } from '../../pipeline/module.f.js'
import { irHeapSlot, withIrHeap } from '../../runtime/heap/bracket.mjs'
import { emitB } from '../../runtime/string/short.f.js'
import { emit } from '../../wasm/module.f.js'
import { layoutOf } from '../../wasm/testlib.mjs'
import { readL1 } from '../bundle/module.mjs'
import { errorTable } from '../link/module.f.js'
import { lower } from '../module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../testlib.f.js'

/** The items of each literal: some rows, and one more that is not full. */
const count = /** @type {const} */ (300)
const places = Array.from({ length: count }, (_, k) => k)

/** A constant, and an array and an object of what a call gives for each place, which throws at the place `x`. */
const text = [
    "const f = (x, k) => { if (x === k) { throw 'at ' + String(k) } return k }",
    `const c = [${places.join()}]`,
    'export const constant = i => c[Number(i)]',
    `export const items = x => [${places.map(k => `f(x, ${k})`).join()}]`,
    `export const fields = x => ({ ${places.map(k => `k${k}: f(x, ${k})`).join()} })`,
].join('\n')

/** The program, lowered over L1 with the debug paged heap, and compiled. */
const compiled = (() => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(new URL('../../../wasm/runtime/l1/error/module.f.js', import.meta.url), 'utf8'))).fast))
    const l1Source = assertOk(readL1())
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, paged: true, debug: true })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyOf(wasmChecked)(program))))))
})()

export const proof = {
    longLiterals: () => {
        const { data, scratch, entries } = layoutOf(compiled)
        const irHeap = irHeapSlot()
        const h = withIrHeap(jsTestHost([], data, entries, emitB, scratch), irHeap.bracket)
        const { exports } = new WebAssembly.Instance(compiled, { 'fjs:host': h.imports })
        assert(irHeap.bind(exports, k => `heap.${k}`))
        assert(h.bind?.(exports) === true)
        /** @type {(name: string, x: unknown) => unknown} */
        const answer = (name, x) => {
            const r = /** @type {(x: bigint) => bigint} */ (exports[name])(h.own(x))
            const got = h.take(r)
            h.imports.drop(r)
            return got
        }
        /** @type {() => void} */ (exports.init)()
        h.keep()
        const check = () => {
            for (const k of [0, 127, 128, count - 1]) { assertEq(answer('constant', k), k) }
            assertStructurallySame(answer('items', -1), places)
            assertStructurallySame(answer('fields', -1), Object.fromEntries(places.map(k => [`k${k}`, k])))
        }
        check()
        // in the first row, in the last place of one, in the first of the next, and in the last row
        for (const name of ['items', 'fields']) {
            for (const k of [0, 127, 128, count - 1]) {
                let threw = false
                try { answer(name, k) } catch { threw = true }
                assert(threw)
                const thrown = h.thrown()
                assertEq(h.take(thrown), `at ${k}`)
                h.imports.drop(thrown)
                h.recover()
            }
        }
        check()
    },
}
