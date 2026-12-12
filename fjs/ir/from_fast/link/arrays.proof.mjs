/**
 * Host proof of a program that builds its arrays and objects in the IR heap
 * ([containers.md](../../../../doc/sasha-gil/ir/containers.md), the
 * lowering with `containers: true`, the default): a program lowered over L1 with the
 * debug paged heap, whose arrays are blocks of the IR heap, reads their
 * length and items through L1, which takes an array of either heap, spreads
 * an array of NaNVM's, which the host hands it, into one of its own,
 * compares an array with itself, and keeps a constant array through the
 * recount that the host's `recover` runs after a caught throw. An array that
 * crosses into NaNVM, as a result, a property of an object of NaNVM's or
 * the argument of a function read as a value, is its NaNVM copy, which it
 * keeps, so it is the same as the copy, and a constant array crosses as
 * one copy until a `recover` revokes it. Its objects are the IR heap's too:
 * a property read, a key that a spread repeats, which keeps its first place
 * and takes its last value, a spread of an object of NaNVM's, a long key, a
 * missing key, identity, and a constant object through the recount. The
 * effect is the run on the host's WebAssembly engine, through its imports.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { check } from '../../check/module.f.js'
import { admitHostObjects, counting, dropAdmitted } from '../../l0/host/count/module.mjs'
import { loadAdmitting } from '../../l0/host/load.mjs'
import { lifetime } from '../../lifetime/module.f.js'
import { host as nativeHost } from '../../native/host/module.mjs'
import { isRefBits } from '../../runtime/box/module.f.js'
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
    "import { join } from '../l0/module.f.js'",
    "const kept = [1, 'ab' + 'cdefgh', [2, 3]]",
    "const keptObject = { s: 'ab' + 'cdefgh', list: [1, 2] }",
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
    '/** @type {() => any} */',
    "export const list = () => [1, 'ab' + 'cdefgh', [2, [3]], 'x']",
    '/** @type {() => any} */',
    'export const keptList = () => kept',
    '/** @type {() => any} */',
    'export const inObject = () => { const a = [1, [2]]; const o = { a, b: a }; return [o.a === a, o.b === o.a, o.a === [1, [2]]] }',
    '/** @type {() => any} */',
    'export const inObjectRead = () => ({ a: [1, 2] })',
    '/** @type {(y: any) => any} */',
    "export const viaValue = y => { const f = x => x.length + y; return [f][0]([1, 'ab' + 'cdefgh']) }",
    '/** @type {(x: any) => any} */',
    'export const field = x => ({ a: x, b: { c: x } }).b.c',
    '/** @type {(x: any) => any} */',
    'export const lastValue = x => ({ ...x, a: 3 })',
    '/** @type {(x: any) => any} */',
    'export const spreadHost = x => ({ ...x, c: 3 })',
    '/** @type {(x: any) => any} */',
    'export const readHost = x => x.a + x.b',
    '/** @type {(x: any) => any} */',
    'export const longKey = x => ({ a: [x], abcdefghijklmnop: x }).abcdefghijklmnop',
    '/** @type {(x: any) => any} */',
    'export const missing = x => ({ a: x }).b',
    '/** @type {() => any} */',
    'export const readKeptObject = () => keptObject.s.length + keptObject.list[1]',
    '/** @type {(x: any) => any} */',
    'export const sameObject = x => { const o = { a: x }; return [o === o, o === { a: x }] }',
    '/** @type {(x: any) => any} */',
    "export const text = x => '' + [1, 'ab' + 'cdefgh', [2, x], null]",
    '/** @type {(x: any) => any} */',
    "export const shortText = x => '' + [x]",
    '/** @type {(x: any) => any} */',
    "export const hostText = x => '' + x",
    '/** @type {(x: any) => any} */',
    "export const joined = x => join(['ab', x, 'ab' + 'cdefgh'], ', ')",
    '/** @type {(x: any) => any} */',
    "export const joinedShort = x => join([x, ''], '')",
    '/** @type {(a: any, b: any) => any} */',
    'export const sameArgs = (a, b) => a === b',
    '/** @type {(a: any) => any} */',
    'export const sameItems = a => a[0] === a[1]',
    '/** @type {(x: any) => any} */',
    "export const textLength = x => [x.length, x + '!']",
    '/** @type {(x: any) => any} */',
    "export const joinedHost = x => join(x, '-')",
].join('\n')

/** The program, lowered over L1 with the debug paged heap and its arrays in the IR heap, and compiled. */
const compiled = (() => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/module.f.js'), 'utf8')))
    const l1 = assertOk(lower(l1Whole, { ...l1Runtime(errors), containers: true })(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, debug: true, containers: true })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(program))))))))
})()

export const proof = {
    // The loader admits a program's inputs into its IR heap once (no-Rust 7e, D9): one host value is one IR value,
    // the program reads them with no import, and `release` gives each root entry back, once.
    loadAdmitting: () => {
        /** @type {{ readonly a: readonly number[] }} */
        const o = { a: [1] }
        const { exports, host: h, first, release } = loadAdmitting((values, l) => counting(values, l.data, l.entries, emitB, l.scratch))(compiled, [o, o, { a: [1] }])
        const sameArgs = /** @type {(x: bigint, y: bigint) => bigint} */ (exports.sameArgs)
        const answer = (/** @type {bigint} */ r) => { const v = h.read(r); h.imports.drop(r); return v }
        assertEq(`${answer(sameArgs(first[0], first[1]))} ${answer(sameArgs(first[0], first[2]))}`, 'true false')
        release()
        // each root entry was given back: a second release finds it stale
        let stale = false
        try { release() } catch { stale = true }
        assert(stale)
    },
    // Each export reads its arrays where it made them, and the constant survives a caught throw's recount.
    run: () => {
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
        const init = /** @type {() => void} */ (exports.init)
        init()
        h.keep()
        /** The value that the export `name` answers for `args`, read by the host, its owner dropped. @type {(name: string, ...args: readonly unknown[]) => unknown} */
        const run = (name, ...args) => {
            const f = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])
            const owned = admitHostObjects(exports, h.own, args, { drop: h.imports.drop, memory: h.imports.memory })
            const r = f(...owned.map(a => a.box))
            owned.forEach(b => dropAdmitted(exports, h.imports.drop, b))
            const got = h.read(r)
            h.imports.drop(r)
            // a call that returned keeps what it left, as the Heap keeps the roots that it took: its entry closed
            // its own bracket (no-Rust L3), so a later recover revokes nothing of it, and the host's cells of it stay
            h.keep()
            return got
        }
        // one admission pass keeps one IR value per host value (no-Rust 7c2, D3), and copies a host's long
        // string, array and object into the IR heap (D9)
        const o = { a: [1] }
        assertEq(run('sameArgs', o, o), true)
        assertEq(run('sameArgs', o, { a: [1] }), false)
        assertEq(run('sameItems', [o, o]), true)
        assertEq(run('sameItems', [o.a, o.a]), true)
        assertEq(run('sameItems', [[1], [1]]), false)
        assertEq(JSON.stringify(run('textLength', 'abcdefghijklmnop')), '[16,"abcdefghijklmnop!"]')
        assertEq(JSON.stringify(run('textLength', ['x', 'abcdefghijk', { k: 'abcdefghijk' }])), '[3,"x,abcdefghijk,[object Object]!"]')
        /** @type {unknown[]} */
        const cyclic = []
        cyclic.push(cyclic)
        assertEq((() => { try { run('sameItems', cyclic); return 'none' } catch (e) { return e } })(), 'fjs:l0 host: admission of a value that holds itself')
        // a refused pass gives back what it built: refusing the same value again grows no memory (of blocks within
        // a page: a block past one is the paged heap's own matter)
        /** @type {unknown[]} */
        const large = Array.from({ length: 500 }, (_, i) => ({ k: `abcdefghijklmnop${i}`, a: [i] }))
        large.push(large)
        /** @type {() => unknown} */
        const refused = () => { try { run('sameItems', large); return 'none' } catch (e) { return e } }
        assertEq(refused(), 'fjs:l0 host: admission of a value that holds itself')
        const grown = h.imports.memory.buffer.byteLength
        for (let k = 0; k < 60; k += 1) { refused() }
        assertEq(h.imports.memory.buffer.byteLength, grown)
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
        // an array that crosses into NaNVM, as a result, a property or an argument, is its NaNVM copy, which it keeps:
        // the same as it, so a crossing of the constant twice answers one copy
        assertEq(JSON.stringify(run('list')), '[1,"abcdefgh",[2,[3]],"x"]')
        const keptList = /** @type {() => bigint} */ (exports.keptList)
        const [k1, k2] = [keptList(), keptList()]
        assertEq(k1, k2)
        // the IR heap's own array, of kind nibble 11: an export's result stays the IR's (no-Rust 7c1)
        assert(isRefBits(k1) && ((k1 >> 48n) & 0xFn) === 11n)
        assertEq(JSON.stringify(h.read(k1)), '[1,"abcdefgh",[2,3]]')
        h.imports.drop(k1)
        h.imports.drop(k2)
        assertEq(JSON.stringify(run('inObject')), '[true,true,false]')
        assertEq(JSON.stringify(run('inObjectRead')), '{"a":[1,2]}')
        assertEq(run('viaValue', 1), 3)
        // objects of the IR heap: a property read, a repeated key's first place and last value, a spread of NaNVM's
        // object into one of the IR heap, a long key, a missing key, identity, and a constant
        // object that a caught throw's recount keeps
        assertEq(run('field', 7), 7)
        assertEq(JSON.stringify(run('lastValue', { a: 1, b: 2 })), '{"a":3,"b":2}')
        assertEq(JSON.stringify(run('spreadHost', { a: 1 })), '{"a":1,"c":3}')
        assertEq(run('readHost', { a: 1, b: 2 }), 3)
        assertEq(run('longKey', 5), 5)
        assertEq(run('missing', 1), undefined)
        assertEq(JSON.stringify(run('sameObject', 1)), '[true,false]')
        assertEq(run('readKeptObject'), 10)
        // an array's string, which L1 joins in NaNVM, and L0's `join` of an array of the IR heap, which joins there,
        // and of a host array, which NaNVM joins
        assertEq(run('text', 'xyz'), '1,abcdefgh,2,xyz,')
        assertEq(run('shortText', 'a'), 'a')
        assertEq(run('hostText', [1, 'abcdefgh']), '1,abcdefgh')
        assertEq(run('joined', 'x'), 'ab, x, abcdefgh')
        assertEq(run('joinedShort', 'ab'), 'ab')
        assertEq(run('joinedHost', ['a', 'b']), 'a-b')
        // a caught throw's recover revokes only the roots that the abandoned call took: the root that parks a copy,
        // which a call that returned took, stays, and so does the host's copy
        let again = false
        try { /** @type {(x: bigint) => bigint} */ (exports.fail)(h.own(undefined)) } catch { again = true }
        assert(again)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(JSON.stringify(run('keptList')), '[1,"abcdefgh",[2,3]]')
        assertEq(run('readKept'), 3)
        assertEq(run('readKeptObject'), 10)
    },
}
