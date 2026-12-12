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
import { check } from '../../check/module.f.js'
import { counting } from '../../l0/host/count/module.mjs'
import { lifetime } from '../../lifetime/module.f.js'
import { host as nativeHost } from '../../native/host/module.mjs'
import { irHeapSlot, withIrHeap } from '../../runtime/heap/bracket.mjs'
import { emitB } from '../../runtime/string/short.f.js'
import { emit } from '../../wasm/module.f.js'
import { layoutOf } from '../../wasm/testlib.mjs'
import { lower } from '../module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../testlib.f.js'
import { errorTable } from './module.f.js'

const here = (/** @type {string} */ path) => new URL(path, import.meta.url)

/** A program with a long string made at `init`, a reader of it, and a call that throws. */
const text = [
    "const long = 'ab' + 'cd' + 'ef'",
    '/** @type {() => any} */',
    'export const read = () => long',
    '/** @type {(x: any) => any} */',
    'export const fail = x => x.y',
].join('\n')

/** The program, lowered over L1 with the debug paged heap, and compiled. */
const compiled = (() => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/module.f.js'), 'utf8')))
    const l1 = assertOk(lower(l1Whole, { ...l1Runtime(errors), containers: true })(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, paged: true, debug: true })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(program))))))))
})()

export const proof = {
    // The constant survives the recount that the host's recover runs after a caught throw.
    constantSurvivesRecount: () => {
        const { data, scratch, entries } = layoutOf(compiled)
        const irHeap = irHeapSlot()
        const h = withIrHeap(counting([], data, entries, emitB, scratch), irHeap.bracket)
        const { exports } = new WebAssembly.Instance(compiled, {
            'fjs:l0': h.imports,
            'fjs:l1-native': nativeHost(h.read, h.made ?? h.own, h.fail),
        })
        assert(irHeap.bind(exports, k => `heap.${k}`))
        // a throw of the program waits in its Heap, which the host reads through its exports (no-Rust 7b3)
        assert(h.bind?.(exports) === true)
        const read = /** @type {() => bigint} */ (exports.read)
        const fail = /** @type {(x: bigint) => bigint} */ (exports.fail)
        /** @type {() => unknown} */
        const readBack = () => {
            const r = read()
            const got = h.read(r)
            h.imports.drop(r)
            return got
        }
        /** @type {() => void} */ (exports.init)()
        h.keep()
        assertEq(readBack(), 'abcdef')
        let threw = false
        try { fail(h.own(undefined)) } catch { threw = true }
        assert(threw)
        assert(h.has_thrown() !== 0)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(readBack(), 'abcdef')
    },
}
