/**
 * An optional linear handle crossing the WebAssembly host boundary.
 * The provider consumes even the empty carrier. Only a present handle
 * releases a resource. A named match arm borrows the narrowed handle.
 *
 * @import { Module } from '../types.ts'
 */

import { assert, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import {
    add, call, call_ref, codeOf, eq, f64, fn, get, hint, if_, int, let_, lit, loop, lt,
    match, misuse, next, only, own, sealed, signature, trap, unit,
} from '../module.f.js'
import { inline } from '../inline/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { compiledOf, thrown } from './proof.mjs'

const handle = sealed('Handle', 'optional')
const some = only(handle, 'some')
const zero = lit(f64, 0)
const one = lit(f64, 1)

/** @type {Module} */
const client = {
    imports: [['Handle', {
        abi: 'test:handle',
        types: [['optional', { carrier: 'i64', variants: ['none', 'some'], kind: 'kind' }]],
        functions: [
            ['kind', signature([['h', handle]], int(0n, 1n))],
            ['empty', signature([], only(handle, 'none'))],
            ['open', signature([], some)],
            ['peek', signature([['h', some]], f64)],
            ['finish', signature([own('h', handle)], unit)],
        ],
    }]],
    functions: [
        ['choose', hint({ inline: 'always' }, fn([['n', f64]], handle, n =>
            if_(eq(n, zero), call('Handle', 'empty', []), call('Handle', 'open', []))))],
        ['take', fn([own('h', handle)], f64, h =>
            let_('v', match(h, [
                [['none'], null, zero],
                [['some'], 'p', call('Handle', 'peek', [get('p')])],
            ]), v => let_('done', call('Handle', 'finish', [h]), () => v)))],
        ['run', fn([['n', f64], ['turns', f64]], f64, (n, turns) =>
            loop('L', [['h', handle, call('self', 'choose', [n])], ['i', f64, zero]], (h, i) =>
                if_(lt(i, turns), next('L', [['h', h], ['i', add(i, one)]]), call_ref(codeOf('take'), [h]))))],
        ...[trap, misuse].map((stop, i) => /** @type {const} */ ([i === 0 ? 'trap' : 'misuse',
            fn([], f64, () => let_('h', call('Handle', 'open', []), () => stop('after open')))])),
    ],
    exports: ['run', 'trap', 'misuse'],
}

/** A fresh external ledger for each run. @param {WebAssembly.Module} binary */
const instance = binary => {
    // Observe the provider through real host memory. Bytes 0 and 1 hold
    // the live flag and trace length. The remaining bytes hold event IDs.
    const ledger = new DataView(new WebAssembly.Memory({ initial: 1 }).buffer)
    const live = () => ledger.getUint8(0) !== 0
    const names = /** @type {const} */ (['open', 'peek', 'finish', 'close'])
    /** @param {typeof names[number]} event */
    const record = event => {
        const size = ledger.getUint8(1)
        assert(size < 4)
        ledger.setUint8(2 + size, names.indexOf(event))
        ledger.setUint8(1, size + 1)
    }
    const events = () => Array.from({ length: ledger.getUint8(1) }, (_, i) => names[ledger.getUint8(2 + i)])
    const provider = /** @type {const} */ ({
        /** @param {bigint} h */
        kind: h => Number(h),
        empty: () => 0n,
        open: () => {
            assert(!live())
            ledger.setUint8(0, 1)
            record('open')
            return 1n
        },
        /** @param {bigint} h */
        peek: h => {
            assert(live() && h === 1n)
            record('peek')
            return 42
        },
        /** @param {bigint} h */
        finish: h => {
            record('finish')
            if (h === 0n) { return }
            assert(live() && h === 1n)
            ledger.setUint8(0, 0)
            record('close')
        },
    })
    const { exports } = new WebAssembly.Instance(binary, { 'test:handle': {
        ...provider, table: new WebAssembly.Table({ initial: 2, element: 'anyfunc' }), table_base: 1,
    } })
    return { exports, events, live }
}

export const proof = /** @type {const} */ ({
    optional: () => {
        const inlined = assertOk(inline(client))
        assert(!inlined.functions.some(([k]) => k === 'choose'))
        for (const m of [client, inlined]) {
            const binary = compiledOf(assertOk(lifetime(m)))
            for (const turns of [0, 3]) {
                for (const present of [0, 1]) {
                    const { exports: { run }, events, live } = instance(binary)
                    assert(typeof run === 'function')
                    assert(run(present, turns) === (present ? 42 : 0))
                    assertStructurallySame(events(), present ? ['open', 'peek', 'finish', 'close'] : ['finish'])
                    assert(!live())
                }
            }
            // Current limitation. An engine trap never returns the external owner.
            for (const name of ['trap', 'misuse']) {
                const { exports, events, live } = instance(binary)
                const stop = exports[name]
                assert(typeof stop === 'function')
                assert(thrown(() => stop()) instanceof WebAssembly.RuntimeError)
                assertStructurallySame(events(), ['open'])
                assert(live())
            }
        }
    },
})
