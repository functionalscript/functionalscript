/**
 * Initialization as observed by a host of independently emitted modules
 * and by the existing specialized static link. The host chooses a schedule.
 *
 * @import { Interface, Module, Term } from '../types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { checkPlain, guardLate, lateConstants } from '../check/module.f.js'
import { link } from '../from_fast/link/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { add, call, constant, eq, f64, fn, if_, let_, lit, signature, trap } from '../module.f.js'
import { compiledOf, thrown } from './proof.mjs'

/** @type {readonly [string, Interface]} */
const trace = ['Trace', {
    abi: 'test:trace', types: [],
    functions: [['mark', signature([['id', f64]], f64)]],
}]

/** @param {string} name @returns {readonly [string, Interface]} */
const source = name => [name, {
    abi: name, types: [], functions: [['read', signature([], f64)]],
}]

/** @param {number} n */
const num = n => lit(f64, n)
/** @param {string} name */
const read = name => call(name, 'read', [])

/**
 * Record an effect, then optionally trap. A guarded read is evidence
 * about this constant, not a general readiness check for the instance.
 * @param {number} id
 * @param {Term} value
 * @param {readonly string[]} dependencies
 * @param {boolean} [fail]
 * @returns {Module}
 */
const node = (id, value, dependencies, fail = false) => ({
    imports: [trace, ...dependencies.map(source)],
    constants: [['value', {
        type: f64, guarded: true,
        value: let_('x', value, x => let_('event', call('Trace', 'mark', [num(id)]), event =>
            fail ? if_(eq(event, num(id)), trap('after effect'), x) : x)),
    }]],
    functions: [['read', fn([], f64, constant('self', 'value'))]],
    exports: ['read'],
})

/** @param {Module} m */
const compile = m => compiledOf(assertOk(lifetime(m)))

const provider = node(1, num(10), [])
const dependent = node(2, add(read('P'), num(1)), ['P'])

/** An observer outside every instance. Each mark returns its argument. */
const observer = () => {
    const log = new DataView(new ArrayBuffer(32))
    /** @param {number} id */
    const mark = id => {
        const n = log.getUint8(0) + 1
        log.setUint8(n, id)
        log.setUint8(0, n)
        return id
    }
    /** @param {WebAssembly.Module} binary @param {WebAssembly.Imports} [imports] */
    const load = (binary, imports = {}) =>
        new WebAssembly.Instance(binary, { 'test:trace': { mark }, ...imports }).exports
    return {
        load,
        mark,
        events: () => Array.from({ length: log.getUint8(0) }, (_, i) => log.getUint8(i + 1)),
    }
}

/** @param {WebAssembly.Exports} instance @param {string} [name] */
const invoke = (instance, name = 'read') => {
    const f = instance[name]
    assert(typeof f === 'function')
    return f()
}

/** @param {WebAssembly.Exports} instance */
const init = instance => invoke(instance, 'init')

/** @param {() => unknown} f */
const traps = f => assert(thrown(f) instanceof WebAssembly.RuntimeError)

/** @type {Module} */
const cycle = {
    imports: [],
    constants: [
        ['a', { type: f64, value: call('self', 'getB', []) }],
        ['b', { type: f64, value: call('self', 'getA', []) }],
    ],
    functions: [
        ['getA', fn([], f64, constant('self', 'a'))],
        ['getB', fn([], f64, constant('self', 'b'))],
    ],
    exports: ['getA', 'getB'],
}

export const proof = /** @type {const} */ ({
    order: () => {
        const { load, events } = observer()
        const p = load(compile(provider))
        const q = load(compile(dependent), { P: p })
        traps(() => invoke(p))
        traps(() => init(q))
        assertStructurallySame(events(), [])
        // Discard the failed instance. A fresh consumer observes P's value.
        const fresh = load(compile(dependent), { P: p })
        init(p)
        init(fresh)
        assertEq(invoke(fresh), 11)
        assertStructurallySame(events(), [1, 2])
    },
    independent: () => {
        const a = compile(provider)
        const b = compile(node(2, num(20), []))
        for (const reverse of [false, true]) {
            const { load, events } = observer()
            const p = load(a)
            const q = load(b)
            for (const item of reverse ? [q, p] : [p, q]) { init(item) }
            assertStructurallySame(events(), reverse ? [2, 1] : [1, 2])
        }
    },
    rawRepeat: () => {
        const { load, events } = observer()
        const p = load(compile(provider))
        init(p)
        init(p)
        assertStructurallySame(events(), [1, 1])
    },
    diamond: () => {
        const common = compile(provider)
        const left = compile(dependent)
        const right = compile(node(3, add(read('P'), num(2)), ['P']))
        const top = compile(node(4, add(read('L'), read('R')), ['L', 'R']))
        for (const shared of [true, false]) {
            const { load, events } = observer()
            const first = load(common)
            const second = shared ? first : load(common)
            const l = load(left, { P: first })
            const r = load(right, { P: second })
            const root = load(top, { L: l, R: r })
            init(first)
            if (first !== second) { init(second) }
            init(l)
            init(r)
            init(root)
            assertEq(invoke(root), 23)
            assertStructurallySame(events(), shared ? [1, 2, 3, 4] : [1, 1, 2, 3, 4])
        }
    },
    firstFailure: () => {
        const { load, events } = observer()
        const p = load(compile(node(1, num(10), [], true)))
        // Mark the start of Q before it could trap on reading P.
        const q = load(compile(node(2, let_('start', call('Trace', 'mark', [num(3)]), () => read('P')), ['P'])), { P: p })
        traps(() => {
            init(p)
            init(q)
            return invoke(q)
        })
        traps(() => invoke(p))
        traps(() => invoke(q))
        assertStructurallySame(events(), [1])
        // Deliberate raw retry. The first effect is repeated.
        traps(() => init(p))
        assertStructurallySame(events(), [1, 1])
    },
    partialFailure: () => {
        const { load, events, mark } = observer()
        const p = load(compile(provider))
        init(p)
        const qBinary = compile(node(2, read('P'), ['P'], true))
        const q = load(qBinary, { P: p })
        traps(() => init(q))
        traps(() => invoke(q))
        assertEq(invoke(p), 10)
        assertStructurallySame(events(), [1, 2])
        // Reuse the same binary and dependency. The new host binding
        // records the same event but clears the injected fault.
        const replacement = load(qBinary, { P: p, 'test:trace': {
            /** @param {number} id */
            mark: id => {
                mark(id)
                return 0
            },
        } })
        init(replacement)
        assertEq(invoke(replacement), 10)
        assertStructurallySame(events(), [1, 2, 2])
    },
    cyclic: () => {
        // Host forwarding functions allow both WASM instances to exist
        // before either reads its peer. Neither can initialize first.
        for (const reverse of [false, true]) {
            const { load, events } = observer()
            /** @type {WebAssembly.Exports} */
            const a = load(compile(node(1, read('B'), ['B'])), { B: { read: () => invoke(b) } })
            const b = load(compile(node(2, read('A'), ['A'])), { A: a })
            traps(() => init(reverse ? b : a))
            assertStructurallySame(events(), [])
        }
        assertEq(assertError(checkPlain(cycle)), 'a: b is read before init evaluates it')
        assertStructurallySame(assertOk(lateConstants(cycle)), ['b'])
        const guarded = observer().load(compile(assertOk(guardLate(cycle))))
        traps(() => init(guarded))
    },
    staticLink: () => {
        const { load, events } = observer()
        const unused = node(1, num(10), [], true)
        const standalone = load(compile(unused))
        traps(() => init(standalone))
        const program = node(2, num(20), [])
        const pruned = assertOk(link(unused)(program))
        assertStructurallySame(pruned.constants?.map(([k]) => k), ['value'])
        const linked = load(compile(pruned))
        init(linked)
        assertEq(invoke(linked), 20)
        assertStructurallySame(events(), [1, 2])
        const used = node(2, call('self', 'l1.read', []), [])
        const retained = assertOk(link(provider)(used))
        const run = load(compile(retained))
        // The specialized merge reconstructs constants without guarded.
        assertEq(invoke(run), 0)
        init(run)
        assertEq(invoke(run), 10)
        assertStructurallySame(events(), [1, 2, 1, 2])
        assertEq(assertError(link(provider)(dependent)), 'L1 imports Trace, and the program Trace P')
    },
})
