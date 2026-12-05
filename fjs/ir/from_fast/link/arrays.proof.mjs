/**
 * Host proof of a program that builds its arrays in the IR heap
 * ([containers.md](../../../../doc/sasha-gil/ir/containers.md), the
 * lowering behind `containers: true`): a program lowered over L1 with the
 * debug paged heap, whose arrays are blocks of the IR heap, reads their
 * length and items through L1, which takes an array of either heap, spreads
 * an array of NaNVM's, which the host hands it, into one of its own,
 * compares an array with itself, and keeps a constant array through the
 * recount that the host's `recover` runs after a caught throw. Each result
 * is a number or a boolean, since an array of the IR heap that crosses
 * into NaNVM is not copied yet. The effect is the run on the host's
 * WebAssembly engine, through its imports.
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

/** A program of arrays of its own: literals, nested, spread, compared, and a constant one, and a call that throws. */
const text = [
    "const kept = [1, 'ab' + 'cdefgh', [2, 3]]",
    '/** @type {() => any} */',
    'export const second = () => [1, 2, 3][1]',
    '/** @type {() => any} */',
    "export const count = () => [1, 'ab' + 'cdefgh', [3], 4].length",
    '/** @type {() => any} */',
    'export const nested = () => [[1, 2], [3]][0][1]',
    '/** @type {(x: any) => any} */',
    'export const spread = x => [...[1, 2], ...x, 5].length',
    '/** @type {(x: any) => any} */',
    'export const spreadItem = x => [...x, 5][1]',
    '/** @type {() => any} */',
    'export const same = () => { const a = [1]; return a === a }',
    '/** @type {() => any} */',
    'export const other = () => [1] === [1]',
    '/** @type {() => any} */',
    'export const readKept = () => kept[2][1]',
    '/** @type {(x: any) => any} */',
    'export const fail = x => x.y',
].join('\n')

/** The program, lowered over L1 with the debug paged heap and its arrays in the IR heap, and compiled. */
const compiled = (() => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/module.f.js'), 'utf8')))
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, debug: true, containers: true })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(program))))))))
})()

export const proof = {
    // Each export reads its arrays where it made them, and the constant survives a caught throw's recount.
    run: () => {
        const { data, entries } = layoutOf(compiled)
        const irHeap = irHeapSlot()
        const h = withIrHeap(counting([], data, entries, emitB), irHeap.bracket)
        const { exports } = new WebAssembly.Instance(compiled, {
            'fjs:l0': h.imports,
            'fjs:l1-native': nativeHost(h.read, h.own, h.fail),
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
        assertEq(run('second'), 2)
        assertEq(run('count'), 4)
        assertEq(run('nested'), 2)
        assertEq(run('spread', [3, 4]), 5)
        assertEq(run('spreadItem', ['a', 'b']), 'b')
        assertEq(run('same'), true)
        assertEq(run('other'), false)
        assertEq(run('readKept'), 3)
        let threw = false
        try { /** @type {(x: bigint) => bigint} */ (exports.fail)(h.own(undefined)) } catch { threw = true }
        assert(threw)
        assert(h.has_thrown() !== 0)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(run('readKept'), 3)
    },
}
