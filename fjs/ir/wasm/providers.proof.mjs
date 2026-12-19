/**
 * Separate WASM instances for the defining ledger, a receiver and a client.
 * Only the test reads the defining ledger. The receiver keeps its own
 * receipt and the sender can ask whether its offer was accepted.
 *
 * @import { Module } from '../types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { inline } from '../inline/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { call, f64, fn, hint, let_, mayFail, own, sealed, signature, unit } from '../module.f.js'
import { token } from '../testlib.f.js'
import { compiledOf, definingLedger, logOf, thrown } from './proof.mjs'

const handle = sealed('Token', 'res')
const takes = own('h', handle)

/** B can borrow and forward the owner. Only A can release the bits. @type {Module} */
const receiver = {
    imports: [token, ['Delivery', {
        abi: 'test:delivery', types: [],
        functions: [['finish', mayFail(signature([takes], unit))]],
    }]],
    functions: [
        ['read', hint({ inline: 'always' }, fn([['h', handle]], f64, h => call('Token', 'peek', [h])))],
        ['take', fn([takes], f64, h => let_('v', call('self', 'read', [h]), v =>
            let_('done', call('Delivery', 'finish', [h]), () => v)))],
        ['back', fn([takes], handle, h => h)],
    ],
    exports: ['take', 'back'],
}

/** @type {Module} */
const client = {
    imports: [token, ['B', {
        abi: 'test:b', types: [],
        functions: [
            ['take', mayFail(signature([takes], f64))],
            ['back', signature([takes], handle)],
        ],
    }]],
    functions: [
        ['offer', hint({ inline: 'always' }, fn([], f64, () => call('B', 'take', [call('Token', 'open', [])])))],
        ['run', fn([], f64, () => call('self', 'offer', []))],
        ['roundTrip', fn([], unit, () => call('Token', 'close', [call('B', 'back', [call('Token', 'open', [])])]))],
    ],
    exports: ['run', 'roundTrip'],
}

const failed = new Error('delivery failed')
const refused = /** @type {const} */ (0)
const accepted = /** @type {const} */ (1)
const attempted = /** @type {const} */ (2)
const confirmed = /** @type {const} */ (3)

/** @param {WebAssembly.Module} binary */
const issuer = binary => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const { exports } = new WebAssembly.Instance(binary, { 'fjs:l0': { memory } })
    const { live, close, open, peek } = exports
    assert(typeof live === 'function' && typeof close === 'function' && typeof open === 'function' && typeof peek === 'function')
    return {
        exports: { open, peek, close }, live,
        events: () => logOf(memory, ['open', 'peek', 'close']),
    }
}

/**
 * One fresh B adapter per offer. The token is the correlation key for
 * this one issuer, with no ID reuse. The receipt is private to B.
 *
 * @param {WebAssembly.Module} binary
 * @param {WebAssembly.Exports} a
 * @param {'ok' | 'reject' | 'accept' | 'beforeClose' | 'lostAck'} fault
 * @param {() => void} nested
 */
const destination = (binary, a, fault, nested) => {
    const record = new DataView(new ArrayBuffer(10))
    const state = () => record.getUint8(8)
    const attempts = () => record.getUint8(9)
    /** @param {bigint} h */
    const finish = h => {
        assert(state() === accepted && h === record.getBigUint64(0))
        record.setUint8(8, attempted)
        record.setUint8(9, attempts() + 1)
        if (fault === 'beforeClose') { throw failed }
        const close = a.close
        assert(typeof close === 'function')
        close(h)
        if (fault === 'lostAck') { throw failed }
        record.setUint8(8, confirmed)
    }
    const { take, back } = new WebAssembly.Instance(binary, {
        'test:token': a, 'test:delivery': { finish },
    }).exports
    assert(typeof take === 'function' && typeof back === 'function')
    return {
        /** @param {bigint} h */
        take: h => {
            assertEq(state(), refused)
            if (fault === 'reject') { throw failed }
            record.setBigUint64(0, h)
            record.setUint8(8, accepted)
            nested()
            if (fault === 'accept') { throw failed }
            return take(h)
        },
        back,
        /** @param {bigint} h */
        accepted: h => state() !== refused && record.getBigUint64(0) === h,
        recover: () => {
            if (state() === accepted) { finish(record.getBigUint64(0)) }
        },
        /** Only a provider with an explicit reconciliation contract can resolve this.
         * @param {(h: bigint) => void} resolve */
        reconcile: resolve => {
            if (state() !== attempted) { return }
            resolve(record.getBigUint64(0))
            record.setUint8(8, confirmed)
        },
        state, attempts,
    }
}

/**
 * A lost receipt leaves an outstanding question. The sender must not
 * guess from the exception or read the issuer's physical state.
 *
 * @param {WebAssembly.Module} binary
 * @param {WebAssembly.Exports} a
 * @param {ReturnType<typeof destination>} b
 * @param {boolean} offline
 */
const sender = (binary, a, b, offline) => {
    const pending = new DataView(new ArrayBuffer(8))
    const reconcile = () => {
        const h = pending.getBigUint64(0)
        if (h === 0n) { return }
        const transferred = b.accepted(h)
        pending.setBigUint64(0, 0n)
        if (!transferred) {
            const close = a.close
            assert(typeof close === 'function')
            close(h)
        }
    }
    /** @param {bigint} h */
    const offer = h => {
        assert(pending.getBigUint64(0) === 0n && h !== 0n)
        pending.setBigUint64(0, h)
        try {
            const v = b.take(h)
            pending.setBigUint64(0, 0n)
            return v
        } catch (e) {
            if (!offline) { reconcile() }
            throw e
        }
    }
    const { run, roundTrip } = new WebAssembly.Instance(binary, {
        'test:token': a, 'test:b': { take: offer, back: b.back },
    }).exports
    assert(typeof run === 'function' && typeof roundTrip === 'function')
    return { run: () => run(), roundTrip: () => roundTrip(), reconcile }
}

/** @param {Module} m @param {string} helper @param {boolean} optimize */
const compile = (m, helper, optimize) => {
    const selected = optimize ? assertOk(inline(m)) : m
    assertEq(selected.functions.some(([k]) => k === helper), !optimize)
    return compiledOf(assertOk(lifetime(selected)))
}

/**
 * An optional issuer-side receipt for one token. The two injected faults
 * happen outside this wrapper. It cannot repair an ambiguous failure
 * between physical close and recording its result.
 * @param {ReturnType<typeof issuer>['exports']} a
 */
const acknowledging = a => {
    const receipt = new DataView(new ArrayBuffer(9))
    /** @param {bigint} h */
    const closed = h => h !== 0n && receipt.getBigUint64(0) === h
    /** @param {bigint} h */
    const close = h => {
        receipt.setUint8(8, receipt.getUint8(8) + 1)
        if (closed(h)) { return }
        assert(h !== 0n && receipt.getBigUint64(0) === 0n)
        a.close(h)
        receipt.setBigUint64(0, h)
    }
    return {
        exports: { ...a, close },
        calls: () => receipt.getUint8(8),
        close,
        /** @param {bigint} h */
        query: h => {
            if (!closed(h)) { close(h) }
        },
    }
}

export const proof = /** @type {const} */ ({
    independent: () => {
        const ledger = compiledOf(assertOk(lifetime(definingLedger)))
        for (const optimize of [false, true]) {
            const receive = compile(receiver, 'read', optimize)
            const send = compile(client, 'offer', optimize)
            for (const fault of /** @type {const} */ (['ok', 'reject', 'accept', 'beforeClose', 'lostAck'])) {
                const a = issuer(ledger)
                const b = destination(receive, a.exports, fault, () => {})
                const c = sender(send, a.exports, b, false)
                if (fault === 'ok') { assertEq(c.run(), 1) }
                else { assert(thrown(c.run) === failed) }
                if (fault === 'accept') {
                    assertEq(a.live(), 1)
                    assertEq(b.state(), accepted)
                }
                b.recover()
                b.recover()
                c.reconcile()
                assertEq(b.attempts(), fault === 'reject' ? 0 : 1)
                assertEq(b.state(), fault === 'reject' ? refused :
                    fault === 'lostAck' || fault === 'beforeClose' ? attempted : confirmed)
                assertEq(a.live(), fault === 'beforeClose' ? 1 : 0)
                assertStructurallySame(a.events(), [
                    'open 1',
                    ...(fault === 'accept' || fault === 'reject' ? [] : ['peek 1']),
                    ...(fault === 'beforeClose' ? [] : ['close 1']),
                ])
            }
            for (const fault of /** @type {const} */ (['beforeClose', 'lostAck'])) {
                for (const policy of /** @type {const} */ (['query', 'close'])) {
                    const a = issuer(ledger)
                    const ack = acknowledging(a.exports)
                    const b = destination(receive, ack.exports, fault, () => {})
                    const c = sender(send, a.exports, b, false)
                    assert(thrown(c.run) === failed)
                    assertEq(b.state(), attempted)
                    assertEq(a.live(), fault === 'beforeClose' ? 1 : 0)
                    b.reconcile(ack[policy])
                    b.reconcile(ack[policy])
                    assertEq(b.state(), confirmed)
                    assertEq(ack.calls(), fault === 'lostAck' && policy === 'close' ? 2 : 1)
                    assertEq(a.live(), 0)
                    assertStructurallySame(a.events(), ['open 1', 'peek 1', 'close 1'])
                }
            }
            for (const fault of /** @type {const} */ (['reject', 'accept'])) {
                const a = issuer(ledger)
                const b = destination(receive, a.exports, fault, () => {})
                const c = sender(send, a.exports, b, true)
                assert(thrown(c.run) === failed)
                assertStructurallySame(a.events(), ['open 1'])
                c.reconcile()
                assertEq(a.live(), fault === 'reject' ? 0 : 1)
                b.recover()
                assertEq(a.live(), 0)
                assertStructurallySame(a.events(), ['open 1', 'close 1'])
            }
            const a = issuer(ledger)
            const inner = destination(receive, a.exports, 'accept', () => {})
            const child = sender(send, a.exports, inner, false)
            const outer = destination(receive, a.exports, 'ok', () => {
                assert(thrown(child.run) === failed)
                assertEq(a.live(), 2)
                inner.recover()
                assertEq(a.live(), 1)
            })
            const parent = sender(send, a.exports, outer, false)
            assertEq(parent.run(), 1)
            parent.roundTrip()
            assertEq(a.live(), 0)
            assertStructurallySame(a.events(), [
                'open 1', 'open 2', 'close 2', 'peek 1', 'close 1', 'open 3', 'close 3',
            ])
        }
    },
})
