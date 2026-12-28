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

/** A program with a long string made at `init`, a reader of it, and a call that throws. */
const text = [
    "const long = 'ab' + 'cd' + 'ef'",
    '/** @type {() => any} */',
    'export const read = () => long',
    '/** @type {(x: any) => any} */',
    'export const fail = x => x.y',
].join('\n')

/**
 * A program of constants that no function reads, so they take no root:
 * `inner` is held by two arrays, an object in one of them and the frame of
 * a function, and `dropped` by nothing, since only its length is read.
 */
const heldText = [
    "const inner = 'gh' + 'ij' + 'kl'",
    'const shared = [inner]',
    'const first = [shared, { inner }]',
    'const second = [shared]',
    'const made = x => () => x',
    'const closure = made(inner)',
    "const dropped = 'mn' + 'op' + 'qr'",
    'const count = [dropped.length, dropped.length]',
    'export const inArray = () => second[0][0]',
    'export const inObject = () => first[1].inner',
    'export const inClosure = () => closure()',
    'export const same = () => first[0] === second[0]',
    'export const counted = () => count[0] + count[1]',
    'export const long = (a, b) => a + b',
    'export const fail = x => x.y',
].join('\n')

/** A program whose constant throws after one that holds a block, where no function reads either. */
const throwingText = [
    "const inner = 'gh' + 'ij' + 'kl'",
    "const g = x => { if (x === 'boom') { throw x + ' thrown by init' } return x }",
    "const thrown = [inner, g('boom')]",
    'const outer = [thrown]',
    'export const f = x => x',
].join('\n')

/** The rows of constants of {@link manyText}, and how many each has: more constants than the Heap's table has roots. */
const rows = /** @type {const} */ (41)
const inRow = /** @type {const} */ (100)

/** A program with `rows` times `inRow` long strings made at `init`, a reader of each by its row and its place there, and a call that throws. */
const manyText = (() => {
    const names = Array.from({ length: rows }, (_, i) => Array.from({ length: inRow }, (_, j) => `c${i}_${j}`))
    return [
        ...names.flat().map(k => `const ${k} = '${k}' + 'cd' + 'ef'`),
        `export const read = (i, j) => [${names.map(row => `[${row.join()}]`).join()}][Number(i)][Number(j)]`,
        'export const fail = x => x.y',
    ].join('\n')
})()

/** A program over L1 with the debug paged heap, compiled. @type {(text: string) => WebAssembly.Module} */
const compiledOf = (() => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(readL1())
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    return text => {
        const { fast, imports } = assertOk(sourceOf(text))
        const program = assertOk(lower({}, { ...l1Runtime(errors), l1, paged: true, debug: true })(fast, imports))
        return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(program))))))
    }
})()

/** An instance of the program `text`, before its `init`, and what a proof does with it. @param {string} text */
const instance = text => {
    const compiled = compiledOf(text)
    const { data, scratch, entries } = layoutOf(compiled)
    const irHeap = irHeapSlot()
    const h = withIrHeap(jsTestHost([], data, entries, emitB, scratch), irHeap.bracket)
    const { exports } = new WebAssembly.Instance(compiled, {
        'fjs:host': h.imports,
    })
    assert(irHeap.bind(exports, k => `heap.${k}`))
    // a throw of the program waits in its Heap, which the host reads through its exports (no-Rust 7b3)
    assert(h.bind?.(exports) === true)
    /** What the export `name` answers for `args`. @type {(name: string, ...args: readonly unknown[]) => unknown} */
    const answer = (name, ...args) => {
        const r = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])(...args.map(x => h.own(x)))
        const got = h.take(r)
        h.imports.drop(r)
        return got
    }
    /** Runs `f`, which throws a value of the program, then the host's `recover`, and answers the value. @type {(f: () => unknown) => unknown} */
    const recovered = f => {
        let threw = false
        try { f() } catch { threw = true }
        assert(threw)
        assert(h.has_thrown() !== 0)
        const thrown = h.thrown()
        const got = h.take(thrown)
        h.imports.drop(thrown)
        h.recover()
        return got
    }
    return { h, answer, recovered, init: /** @type {() => void} */ (exports.init) }
}

export const proof = {
    // The constant survives the recount that the host's recover runs after a caught throw.
    constantSurvivesRecount: () => {
        const { h, answer, recovered, init } = instance(text)
        init()
        h.keep()
        assertEq(answer('read'), 'abcdef')
        recovered(() => answer('fail', undefined))
        assertEq(answer('read'), 'abcdef')
    },
    // Constants with no root of their own survive it where a constant that a function reads holds them, in an array, an
    // object or a function's frame, one block for all; and one that nothing holds, freed there, is read by nothing.
    // Each round makes blocks after the recount, which would take the place of one freed by mistake.
    heldConstantsSurviveRecount: () => {
        const { h, answer, recovered, init } = instance(heldText)
        init()
        h.keep()
        const check = () => {
            for (const name of ['inArray', 'inObject', 'inClosure']) { assertEq(answer(name), 'ghijkl') }
            assertEq(answer('same'), true)
            assertEq(answer('counted'), 12)
        }
        check()
        for (const _ of [0, 1, 2]) {
            recovered(() => answer('fail', undefined))
            assertEq(answer('long', 'uvwxyz', '012345'), 'uvwxyz012345')
            check()
        }
    },
    // A program of more constants than the Heap's table has roots starts, and each constant survives the recount: arrays
    // of the IR heap hold them all, under one root. The second recount finds the counts that the first left.
    manyConstantsSurviveRecount: () => {
        const { h, answer, recovered, init } = instance(manyText)
        init()
        h.keep()
        const check = () => {
            for (let i = 0; i < rows; i++) {
                for (let j = 0; j < inRow; j++) { assertEq(answer('read', i, j), `c${i}_${j}cdef`) }
            }
        }
        check()
        for (const _ of [0, 1]) {
            recovered(() => answer('fail', undefined))
            check()
        }
    },
    // `init` evaluates a constant that takes no root: what it throws reaches the host, which recovers.
    throwingConstant: () => {
        const { recovered, init } = instance(throwingText)
        assertEq(recovered(init), 'boom thrown by init')
    },
}
