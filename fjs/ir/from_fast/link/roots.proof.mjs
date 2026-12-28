/**
 * Host proof of [rootConstants](./module.f.js) (H4e,
 * [h4.md, choice 3](../../../../doc/sasha-gil/ir/h4.md#3-root-table)): a
 * program whose constant is a long IR string, made by `concat` at `init`,
 * is lowered with the debug paged heap, whose recount after a caught throw
 * frees each block that no root holds, and whose `check` traps on a freed
 * block. A call that throws, then the host's `recover`, runs the recount;
 * the constant must still read back afterwards, so its block is rooted. The
 * effect is the run on the host's WebAssembly engine, through its imports.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { jsTestHost } from '../../host/js/test/module.mjs'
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

/**
 * A program with a long string made at `init`, a reader of it, a reader of
 * another that only a constant array holds, and a call that throws.
 */
const text = [
    "const long = 'ab' + 'cd' + 'ef'",
    '/** @type {() => any} */',
    'export const read = () => long',
    "const inner = 'gh' + 'ij' + 'kl'",
    'const outer = [inner, [inner]]',
    '/** @type {() => any} */',
    'export const readInner = () => outer[1][0]',
    '/** @type {(x: any) => any} */',
    'export const fail = x => x.y',
].join('\n')

/** The program, lowered over L1 with the debug paged heap, and compiled. */
const compiled = (() => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(readL1())
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, paged: true, debug: true })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(program))))))
})()

export const proof = {
    // The constant survives the recount that the host's recover runs after a caught throw, and so does the one with no
    // root of its own, which the constant that holds it keeps.
    constantSurvivesRecount: () => {
        const { data, scratch, entries } = layoutOf(compiled)
        const irHeap = irHeapSlot()
        const h = withIrHeap(jsTestHost([], data, entries, emitB, scratch), irHeap.bracket)
        const { exports } = new WebAssembly.Instance(compiled, {
            'fjs:host': h.imports,
        })
        assert(irHeap.bind(exports, k => `heap.${k}`))
        // a throw of the program waits in its Heap, which the host reads through its exports (no-Rust 7b3)
        assert(h.bind?.(exports) === true)
        const read = /** @type {() => bigint} */ (exports.read)
        const readInner = /** @type {() => bigint} */ (exports.readInner)
        const fail = /** @type {(x: bigint) => bigint} */ (exports.fail)
        /** @type {(from: () => bigint) => unknown} */
        const readBack = from => {
            const r = from()
            const got = h.take(r)
            h.imports.drop(r)
            return got
        }
        /** @type {() => void} */ (exports.init)()
        h.keep()
        assertEq(readBack(read), 'abcdef')
        assertEq(readBack(readInner), 'ghijkl')
        let threw = false
        try { fail(h.own(undefined)) } catch { threw = true }
        assert(threw)
        assert(h.has_thrown() !== 0)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(readBack(read), 'abcdef')
        assertEq(readBack(readInner), 'ghijkl')
    },
}
