/**
 * Compare the checked endpoints, then deliberately bind them even on
 * mismatch. A numeric result can conceal release in the wrong ledger.
 *
 * @import { Interface, Module, Param } from '../types.ts'
 */

import { assert, assertEq, assertNotNullish, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { check } from '../check/module.f.js'
import { sameShape } from '../check/binding/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { call, f64, fn, let_, own, sealed, signature, unit } from '../module.f.js'
import { ledger, token } from '../testlib.f.js'
import { compiledOf, logOf, thrown } from './proof.mjs'

const resource = sealed('Token', 'res')
const second = sealed('Other', 'res')

/** Same carrier and member spellings, different nominal owner. @type {readonly [string, Interface]} */
const other = ['Other', {
    abi: 'test:other',
    types: token[1].types,
    functions: [
        ['peek', signature([['r', second]], f64)],
        ['close', signature([own('r', second)], unit)],
    ],
}]

/** @param {boolean} consumes @param {boolean} distinct @returns {Module} */
const receiver = (consumes, distinct) => {
    const type = distinct ? second : resource
    const api = distinct ? other : token
    /** @type {Param} */
    const p = consumes ? own('x', type) : ['x', type]
    return {
        imports: [api],
        functions: [['visit', fn([p], f64, x => {
            const read = call(api[0], 'peek', [x])
            return consumes ? let_('v', read, v => let_('d', call(api[0], 'close', [x]), () => v)) : read
        })]],
        exports: ['visit'],
    }
}

/** @param {boolean} gives @returns {Module} */
const client = gives => ({
    imports: [token, ['B', {
        abi: 'test:b', types: [],
        functions: [['visit', signature([gives ? own('r', resource) : ['r', resource]], f64)]],
    }]],
    functions: [['run', fn([], f64, () => let_('r', call('Token', 'open', []), r => {
        const result = call('B', 'visit', [r])
        return gives ? result : let_('v', result, v => let_('d', call('Token', 'close', [r]), () => v))
    }))]],
    exports: ['run'],
})

/** Each instance has a private table starting with token 1. @param {WebAssembly.Module} binary */
const table = binary => {
    const memory = new WebAssembly.Memory({ initial: 1 })
    const { exports } = new WebAssembly.Instance(binary, { 'fjs:l0': { memory } })
    const { live, open } = exports
    assert(typeof live === 'function' && typeof open === 'function')
    return { exports, live, open, events: () => logOf(memory, ['open', 'peek', 'close']) }
}

/**
 * @param {boolean} gives
 * @param {boolean} consumes
 * @param {'same' | 'nominal' | 'instance'} target
 */
const bind = (gives, consumes, target) => {
    const c = assertOk(lifetime(client(gives)))
    const b = assertOk(lifetime(receiver(consumes, target === 'nominal')))
    const required = assertNotNullish(assertOk(check(c)).imports.find(([k]) => k === 'B')?.[1].functions.find(([k]) => k === 'visit'))[1]
    const actual = assertNotNullish(assertOk(check(b)).functions.find(([k]) => k === 'visit'))[1]
    const compatible = sameShape(required, actual)
    const binary = compiledOf(ledger)
    const a = table(binary)
    const destination = target === 'same' ? a : table(binary)
    if (destination !== a) { assertEq(destination.open(), 1n) }
    const visit = new WebAssembly.Instance(compiledOf(b), {
        [target === 'nominal' ? 'test:other' : 'test:token']: destination.exports,
    }).exports
    const { run } = new WebAssembly.Instance(compiledOf(c), {
        'test:token': a.exports, 'test:b': visit,
    }).exports
    assert(typeof run === 'function')
    return { compatible, a, destination, run: () => run() }
}

const complete = /** @type {const} */ (['open 1', 'peek 1', 'close 1'])

export const proof = /** @type {const} */ ({
    // Both directions agree on who closes, despite different parameter names.
    compatible: () => {
        for (const owns of [false, true]) {
            const { compatible, run, a } = bind(owns, owns, 'same')
            assert(compatible)
            assertEq(run(), 1)
            assertStructurallySame(a.events(), complete)
            assertEq(a.live(), 0)
        }
    },
    // The callee already closed the borrow. The caller's close traps.
    premature: () => {
        const { compatible, run, a } = bind(false, true, 'same')
        assert(!compatible)
        assert(thrown(run) instanceof WebAssembly.RuntimeError)
        assertStructurallySame(a.events(), complete)
        assertEq(a.live(), 0)
    },
    // The consumer believes it moved the owner. Neither party closes.
    abandoned: () => {
        const { compatible, run, a } = bind(true, false, 'same')
        assert(!compatible)
        assertEq(run(), 1)
        assertStructurallySame(a.events(), ['open 1', 'peek 1'])
        assertEq(a.live(), 1)
    },
    // Identical bits can designate two different live resources. Even
    // nominally identical interfaces need a consistent instance binding.
    wrongTable: () => {
        for (const target of /** @type {const} */ (['nominal', 'instance'])) {
            const { compatible, run, a, destination } = bind(true, true, target)
            assertEq(compatible, target === 'instance')
            assertEq(run(), 1)
            assertStructurallySame(a.events(), ['open 1'])
            assertEq(a.live(), 1)
            assertStructurallySame(destination.events(), complete)
            assertEq(destination.live(), 0)
        }
    },
})
