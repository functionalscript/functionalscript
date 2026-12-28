/**
 * Host proof of a program whose function values are the IR heap's
 * ([functions.md](../../../../doc/sasha-gil/ir/functions.md), choices 1
 * to 3): a program lowered over L1 with the debug paged heap behind
 * containers, on the JavaScript host. A function that the program
 * makes is a block of the IR heap, which its code reads its captures from;
 * a call of one is a `call_ref` of its code, whether the program calls it
 * or L1's `call` does; a function that the host passes stays the host's,
 * and a call of it borrows the IR array of its arguments, which the host
 * reads through `any.length` and `any.host_raw_item` (no-Rust 7b1); and a
 * function of the IR heap
 * that crosses into NaNVM is its copy, which the host calls through the
 * entry that crosses its result, and which it keeps, so it stays the same
 * at each crossing (choice 3). The effect is the run on the host's WebAssembly engine, through its
 * imports.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { readFileSync } from 'node:fs'
import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { admitHostObjects, dropAdmitted, isIrFunction, isIrFunctionBits, keepFunction } from '../../host/js/module.mjs'
import { jsTestHost } from '../../host/js/test/module.mjs'
import { loadProgram } from '../../l0/host/load.mjs'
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

/** A program that makes function values, calls them and a function constant, reads their length, throws, and lets one escape, twice. @type {string} */
const text = [
    '/** @type {(a: any, b: any) => any} */',
    'export const local = (a, b) => {',
    '    const fs = [(/** @type {any} */ x) => a + x]',
    '    const f = fs[0]',
    '    return f(b)',
    '}',
    '/** @type {(f: any, x: any) => any} */',
    'export const twice = (f, x) => f(f(x))',
    '/** @type {(a: any) => any} */',
    'export const lengthOf = a => {',
    '    const fs = [(/** @type {any} */ x, /** @type {any} */ y) => a + x + y]',
    '    return fs[0].length',
    '}',
    '/** @type {(a: any) => any} */',
    'export const escape = a => {',
    '    const s = a + a',
    '    return [(/** @type {any} */ x) => s + x]',
    '}',
    '/** @type {(a: any) => any} */',
    'export const same = a => {',
    '    const f = [(/** @type {any} */ x) => a + x][0]',
    '    return [f, f]',
    '}',
    'const inc = (/** @type {any} */ x) => x + 1',
    '/** @type {() => any} */',
    'export const incOf = () => inc',
    '/** @type {(x: any) => any} */',
    'export const callInc = x => {',
    '    const fs = [inc]',
    '    return fs[0](x)',
    '}',
    '/** @type {(x: any) => any} */',
    'export const fail = x => x.y',
    '/** @type {(n: any) => any} */',
    'export const callLocal = n => {',
    '    const zero = n - n',
    '    const fs = [(/** @type {any} */ a, /** @type {any} */ b) => a + b]',
    '    const f = fs[0]',
    '    let s = { i: zero, acc: zero }',
    '    while (s.i < n) {',
    '        s = { i: s.i + 1, acc: f(s.acc, s.i) }',
    '    }',
    '    return s.acc',
    '}',
    '/** @type {(f: any) => any} */',
    'export const callNone = f => f()',
    '/** @type {(f: any, a: any) => any} */',
    'export const callShared = (f, a) => f(a, a)',
    '/** @type {(f: any) => any} */',
    'export const callSharedIr = f => { const a = [1]; return f(a, [a, { b: a }]) }',
    '/** @type {(f: any) => any} */',
    'export const roundTrip = f => { const a = [1]; const o = { a }; const r = f(a, o); return [r[0] === a, r[1] === o, r[2][0] === a] }',
    '/** @type {(a: any) => any} */',
    'export const curry = a => [(/** @type {any} */ b) => [(/** @type {any} */ c) => a + b + c]]',
    'export const wrap = () => [(/** @type {any} */ f) => [(/** @type {any} */ x) => f(x)]]',
    '/** @type {(f: any, x: any) => any} */',
    'export const nestedHost = (f, x) => f([x]) === x',
    'export const hostChild = (f, x) => f(x) === x[0]',
    '/** @type {(a: any) => any} */',
    'export const capture = a => [() => [a(), [a]]]',
    '/** @type {(a: any) => any} */',
    'export const nest = a => {',
    '    const f = () => a',
    '    return [() => f]',
    '}',
    '/** @type {() => any} */',
    "export const sharedResult = () => { const a = [1]; const o = { a, b: a, ['__proto__']: a }; return [a, a, o, o] }",
    '/** @type {(f: any, a: any) => any} */',
    'export const callBuilt = (f, a) => f([a, 1], { x: a }, a + a)',
    '/** @type {(f: any, x: any) => any} */',
    'export const callNested = (f, x) => f((/** @type {any} */ y) => y + x)',
    '/** @type {(f: any) => any} */',
    'export const callCatch = f => f((/** @type {any} */ y) => y.z)',
    '/** @type {(f: any, d: any) => any} */',
    'export const callDepth = (f, d) => f(() => d())',
    '/** @type {(f: any, a: any) => any} */',
    'export const callGrow = (f, a) => f([a, a + a], (/** @type {any} */ n) => {',
    '    const zero = n - n',
    '    let s = { i: zero, acc: [a] }',
    '    while (s.i < n) {',
    '        s = { i: s.i + 1, acc: [...s.acc, ...s.acc] }',
    '    }',
    '    return s.acc.length',
    '})',
    '/** @type {(x: any) => any} */',
    'export const bang = x => x + "!"',
    '/** @type {(x: any) => any} */',
    'export const prop = x => x.y + "!"',
    '/** @type {(f: any) => any} */',
    'export const bangOf = f => f() + "!"',
    '/** @type {(x: any) => any} */',
    'export const thrower = x => [() => { throw [(/** @type {any} */ y) => x + y] }]',
].join('\n')

/**
 * The program, lowered over L1 with the debug paged heap and its function values in the IR heap, and compiled.
 *
 * @type {() => WebAssembly.Module}
 */
const compile = () => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const l1Source = assertOk(readL1())
    const l1 = assertOk(lower(l1Whole, l1Runtime(errors))(l1Source.fast, l1Source.imports))
    const { fast, imports } = assertOk(sourceOf(text))
    const program = assertOk(lower({}, { ...l1Runtime(errors), l1, debug: true })(fast, imports))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(program))))))
}

const compiled = compile()

/** An instance of `module` on a JavaScript host with the Heap bracket and the host's readers bound. @type {(module: WebAssembly.Module) => { readonly h: import('../../l0/host/types.ts').Counting, readonly exports: WebAssembly.Exports }} */
const instance = module => {
    const { data, scratch, entries } = layoutOf(module)
    const irHeap = irHeapSlot()
    const h = withIrHeap(jsTestHost([], data, entries, emitB, scratch), irHeap.bracket)
    const { exports } = new WebAssembly.Instance(module, {
        'fjs:host': h.imports,
    })
    assert(irHeap.bind(exports, k => `heap.${k}`))
    assert(h.bind?.(exports) === true)
    const init = /** @type {() => void} */ (exports.init)
    init()
    h.keep()
    return { h, exports }
}

/**
 * The depth of the Heap that a host function reads inside a function of the program that a host function calls,
 * inside the export `callDepth`: 2, the export's entry and the function's (no-Rust L3).
 *
 * @type {(module: WebAssembly.Module) => void}
 */
const depthInside = module => {
    const { h, exports } = instance(module)
    const depth = /** @type {() => number} */ (exports['heap.depth'])
    const f = h.own((/** @type {() => unknown} */ g) => g())
    const d = h.own(() => depth())
    const r = /** @type {(f: bigint, d: bigint) => bigint} */ (exports.callDepth)(f, d)
    assertEq(h.take(r), 2)
    h.imports.drop(r)
    h.imports.drop(f)
    h.imports.drop(d)
    assertEq(depth(), 0)
}

export const proof = /** @type {const} */ ({
    // `init` makes the value of each module function used as one, `inc` here, with its empty frame in the IR heap, so it
    // calls no import of the host (no-Rust 7b2, witness 6 of host-boundary-inventory.md)
    initBudget: () => {
        const { data, scratch, entries } = layoutOf(compiled)
        const h = jsTestHost([], data, entries, emitB, scratch)
        // every function import refuses its call, so `init` runs only where it calls none; the budget is observed
        // with no state kept apart from the instance (Codex P1 on #4504, fjs/AGENTS.md §3.1)
        /** @type {(name: string) => () => never} */
        const refused = name => () => { throw `called ${name}` }
        /** @type {(imports: object) => WebAssembly.ModuleImports} */
        const refusing = imports => Object.fromEntries(Object.entries(imports).map(([k, f]) => [k, typeof f === 'function' ? refused(k) : f]))
        const { exports } = new WebAssembly.Instance(compiled, {
            'fjs:host': refusing(h.imports),
        })
        const init = /** @type {() => void} */ (exports.init)
        init()
    },
    // A program admits the host's strings, an input and a host callee's answer, as String's heap module reads only
    // strings of the IR (Codex P2 on #4554).
    legacyStrings: () => {
        const long = 'a host string too long to be short'
        /** The answers of `bang` and `bangOf` on the JavaScript host, or what each threw. @type {(module: WebAssembly.Module) => readonly unknown[]} */
        const answers = module => {
            const { h, exports } = instance(module)
            /** @type {(name: string, v: unknown) => unknown} */
            const one = (name, v) => {
                const x = h.own(v)
                try {
                    const r = /** @type {(x: bigint) => bigint} */ (exports[name])(x)
                    const got = h.take(r)
                    h.imports.drop(r)
                    return got
                } catch (e) {
                    return `threw ${e}`
                } finally {
                    h.imports.drop(x)
                }
            }
            return [one('bang', long), one('bangOf', () => long)]
        }
        assertEq(answers(compiled).join('|'), `${long}!|${long}!`)
    },
    // A first value of the loader that is a long string becomes a string of the IR once the program is bound, as `own`
    // makes one (Codex P2 on #4554, second round).
    firstStrings: () => {
        const long = 'a host string too long to be short'
        const big = 1n << 100n
        const { exports, host } = loadProgram((values, { data, scratch, entries }) => jsTestHost(values, data, entries, emitB, scratch))(compiled, [long, big])
        /** The value that the export `name` answers for `x`, read by the host, its owner dropped. @type {(name: string, x: bigint) => unknown} */
        const answer = (name, x) => {
            const r = /** @type {(x: bigint) => bigint} */ (exports[name])(x)
            const got = host.take(r)
            host.imports.drop(r)
            return got
        }
        assertEq(answer('bang', host.first[0]), `${long}!`)
        assertEq(answer('bang', host.first[1]), `${big}!`)
        // a container of the host's reaches no program: the loader copies one into the IR at the entry
        // (`loadAdmitting`), and a program reads none of the host's (S2)
        let refused = false
        try { answer('prop', host.own({ y: long })) } catch { refused = true }
        assert(refused)
        host.recover()
        // the admitted first string stays the loader's across a caught throw's recover (Codex P2 on #4554, third
        // round)
        let threw = false
        try { answer('fail', host.own(undefined)) } catch { threw = true }
        assert(threw)
        if (host.has_thrown() !== 0) { host.imports.drop(host.thrown()) }
        host.recover()
        const recoverTo = /** @type {(d: number) => void} */ (exports['heap.recover_to'])
        recoverTo(0)
        assertEq(answer('bang', host.first[0]), `${long}!`)
    },
    // A function that crosses to the host is called through an entry that brackets the Heap.
    depthInside: () => depthInside(compiled),
    // A function of the IR that a function of the IR throws, inside an array, stays callable once the host caught it:
    // the thrown value stays held while it holds a function (Codex P2 on #4563).
    thrownFunction: () => {
        const { h, exports } = instance(compiled)
        const r = /** @type {(x: bigint) => bigint} */ (exports.thrower)(h.own(10))
        const [f] = /** @type {readonly [() => unknown]} */ (h.take(r))
        /** @type {unknown} */
        let caught = null
        try { f() } catch (e) { caught = e }
        const [g] = /** @type {readonly [(y: number) => number]} */ (caught)
        assertEq(g(2), 12)
        h.imports.drop(r)
    },
    // A host with no value of its own in the program keeps a function without reading its frame, which could reach all
    // that the program holds; one with a value there reads the frame, to pin what it finds.
    keepWithNoWalk: () => {
        const { data, scratch, entries } = layoutOf(compiled)
        const h = jsTestHost([], data, entries, emitB, scratch)
        const { exports } = new WebAssembly.Instance(compiled, { 'fjs:host': h.imports })
        const frameItem = /** @type {(f: bigint, i: number) => bigint} */ (exports['any.host_frame_item'])
        /** The items of frames that the host read. @type {number[]} */
        const reads = []
        assert(h.bind?.({
            ...exports,
            'any.host_frame_item': (/** @type {bigint} */ f, /** @type {number} */ i) => {
                reads.push(i)
                return frameItem(f, i)
            },
        }) === true)
        const init = /** @type {() => void} */ (exports.init)
        init()
        const r = /** @type {(a: bigint) => bigint} */ (exports.escape)(h.own('abcdefgh'))
        const [f] = /** @type {readonly ((x: unknown) => unknown)[]} */ (h.take(r))
        const kept = keepFunction(f)
        assertEq(reads.length, 0)
        assertEq(kept('i'), 'abcdefghabcdefghi')
        const own = h.own(() => 42)
        const keptBeside = keepFunction(f)
        assert(reads.length > 0)
        keptBeside.release()
        kept.release()
        h.imports.drop(own)
        h.imports.drop(r)
    },
    // Each export answers what JavaScript answers and leaves nothing behind, and a function that escapes is callable.
    run: () => {
        const { data, scratch, entries } = layoutOf(compiled)
        const irHeap = irHeapSlot()
        const h = withIrHeap(jsTestHost([], data, entries, emitB, scratch), irHeap.bracket)
        const { exports } = new WebAssembly.Instance(compiled, {
            'fjs:host': h.imports,
        })
        assert(irHeap.bind(exports, k => `heap.${k}`))
        // a host callee reads the IR array of its arguments through the program's exports (no-Rust 7b1)
        assert(h.bind?.(exports) === true)
        const init = /** @type {() => void} */ (exports.init)
        init()
        h.keep()
        /** The value that the export `name` answers for `args`, read by the host, its owner dropped. @type {(name: string, ...args: readonly unknown[]) => unknown} */
        const run = (name, ...args) => {
            const f = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])
            // the inputs are admitted, as the loader admits them (`loadAdmitting`): a program reads no container of
            // the host's (S2)
            const owned = admitHostObjects(exports, h.own, args, { drop: h.imports.drop, memory: h.imports.memory })
            const r = f(...owned.map(a => a.box))
            owned.forEach(a => dropAdmitted(exports, h.imports.drop, a))
            const got = h.take(r)
            h.imports.drop(r)
            return got
        }
        // a function of the IR heap, called through L1's `call`, reads its capture from its frame
        assertEq(run('local', 2, 3), 5)
        assertEq(run('local', 'a', 'b'), 'ab')
        // a function of the host's borrows the IR array of its arguments and reads it item by item (no-Rust 7b1)
        assertEq(run('twice', (/** @type {number} */ x) => x * 2, 3), 12)
        assertEq(run('callNone', (/** @type {unknown[]} */ ...xs) => xs.length), 0)
        // an input given twice is one value inside the call
        const o = { y: 1 }
        assertEq(run('callShared', (/** @type {unknown} */ a, /** @type {unknown} */ b) => a === b, o), true)
        // an IR array or object that a call's arguments, or a result, hold twice is one host value
        assertEq(run('callSharedIr', (/** @type {unknown} */ a, /** @type {any} */ b) => a === b[0] && a === b[1].b), true)
        // an array or object of the IR's that a host callee was given and hands back is the same value again, at the
        // top of its answer or inside it (Codex P2 on #4509)
        assertEq(/** @type {unknown[]} */ (run('roundTrip', (/** @type {unknown} */ a, /** @type {unknown} */ o) => [a, o, [a]])).join(), 'true,true,true')
        // a value inside an IR array that a host callee was given is that same value when the callee answers it
        // (Codex P2 on #4549)
        assertEq(run('nestedHost', (/** @type {unknown[]} */ a) => a[0], [1]), true)
        // and so does a container that an input holds (Codex P2 on #4549, second round)
        assertEq(run('hostChild', (/** @type {unknown[]} */ a) => a[0], [[1]]), true)
        const shared = /** @type {any[]} */ (run('sharedResult'))
        assertEq([shared[0] === shared[1], shared[2] === shared[3], shared[2].a === shared[0], shared[2].b === shared[0]].join(), 'true,true,true,true')
        // a key `__proto__` is an own property of the host's object, not its prototype
        assertEq(Object.getPrototypeOf(shared[2]) === Object.prototype && Object.hasOwn(shared[2], '__proto__'), true)
        // arrays, objects and long strings that the program builds cross as the host's values
        assertEq(JSON.stringify(run('callBuilt', (/** @type {unknown[]} */ ...xs) => xs, 'abcdefgh')),
            JSON.stringify([['abcdefgh', 1], { x: 'abcdefgh' }, 'abcdefghabcdefgh']))
        assertEq(run('callBuilt', (/** @type {unknown[]} */ ...xs) => xs.length, 7n), 3)
        // a host callee that calls back a function of the IR heap, inside the call
        assertEq(run('callNested', (/** @type {(y: number) => number} */ g) => g(1) + g(2), 10), 23)
        // a function of the IR heap that a host callee takes is borrowed for the call: kept inside it, it outlives it
        /** @type {unknown[]} */
        const stashed = []
        assertEq(run('callNested', (/** @type {(y: number) => number} */ g) => { stashed.push(g, keepFunction(g)); return g(1) }, 10), 11)
        const [stale, keptInside] = /** @type {[(y: number) => number, ((y: number) => number) & { release: () => void }]} */ (stashed)
        assertEq((() => { try { return stale(1) } catch (e) { return e } })(), 'fjs:l0 host: a call of an IR function past its borrow: keep it while it is borrowed')
        assertEq(keptInside(5), 15)
        keptInside.release()
        // kept inside a host callee that then throws, a function outlives the recover of the abandoned call: its root
        // entry is no call's (Codex P1 on #4515)
        /** @type {(((...xs: unknown[]) => unknown) & { readonly release: () => void })[]} */
        const keptThrown = []
        let thrownAfterKeep = false
        try {
            run('callNested', (/** @type {(y: number) => number} */ g) => { keptThrown.push(keepFunction(g)); throw 'after keep' }, 10)
        } catch { thrownAfterKeep = true }
        assert(thrownAfterKeep)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(keptThrown[0](5), 15)
        keptThrown[0].release()
        // a result that a host callee reads from another export and holds past its own throw outlives the recover of
        // the abandoned call too: its root entry is no call's (Codex P1 on #4515)
        /** @type {bigint[]} */
        const heldOwners = []
        /** @type {unknown[]} */
        const heldResults = []
        let thrownAfterRead = false
        try {
            run('callNested', () => {
                const owner = /** @type {(a: bigint) => bigint} */ (exports.escape)(h.own('ab'))
                heldOwners.push(owner)
                heldResults.push(h.take(owner))
                throw 'after read'
            }, 10)
        } catch { thrownAfterRead = true }
        assert(thrownAfterRead)
        h.imports.drop(h.thrown())
        h.recover()
        const heldEscape = /** @type {readonly ((x: string) => string)[]} */ (heldResults[0])[0]
        assertEq(heldEscape('c'), 'ababc')
        h.imports.drop(heldOwners[0])
        // two results with the same bits, a function constant that two calls answer, are one value: what the host
        // borrows in them ends with the drop of the last (Codex P2 on #4515)
        const incOf = /** @type {() => bigint} */ (exports.incOf)
        const firstOwner = incOf()
        const secondOwner = incOf()
        const firstInc = /** @type {(x: number) => number} */ (h.take(firstOwner))
        const secondInc = /** @type {(x: number) => number} */ (h.take(secondOwner))
        h.imports.drop(firstOwner)
        assertEq(secondInc(1), 2)
        h.imports.drop(secondOwner)
        assertEq((() => { try { return firstInc(1) } catch (e) { return e } })(), 'fjs:l0 host: a call of an IR function past its borrow: keep it while it is borrowed')
        // a throw of the program waits in its Heap until the host takes it (no-Rust 7b3): one inside a host callback,
        // which the host catches as the value thrown, then another at the top, which the host recovers from, and the
        // instance still runs (witness 4 of host-boundary-inventory.md)
        const caught = run('callCatch', (/** @type {(y: unknown) => unknown} */ g) => {
            try { return g(undefined) } catch (e) { return `caught:${e}` }
        })
        assertEq(caught, 'caught:TypeError: Cannot convert undefined or null to object')
        // each entry brackets the Heap itself (no-Rust L3): the callback's entry, which the trap abandoned, is recovered
        // by the host's wrapper that caught it, and the export's own `leave` closes the call, so no call stays open
        const depth = /** @type {() => number} */ (exports['heap.depth'])
        assertEq(depth(), 0)
        let again = false
        try { run('fail', undefined) } catch { again = true }
        assert(again)
        assert(h.has_thrown() !== 0)
        h.imports.drop(h.thrown())
        assert(h.has_thrown() === 0)
        h.recover()
        assertEq(depth(), 0)
        assertEq(run('callInc', 5), 6)
        assertEq(depth(), 0)
        // the memory grows during a host callback that calls back into the program, after the host read its
        // arguments: they are the host's values by then, so a growth that detaches the old buffer cannot touch them
        // (witness 10 of host-boundary-inventory.md)
        const before = h.imports.memory.buffer.byteLength
        const grown = run('callGrow', (/** @type {unknown[]} */ xs, /** @type {(n: number) => number} */ grow) => {
            const n = grow(17)
            return [n, ...xs]
        }, 'abcdefgh')
        assert(h.imports.memory.buffer.byteLength > before)
        assertEq(JSON.stringify(grown), JSON.stringify([2 ** 17, 'abcdefgh', 'abcdefghabcdefgh']))
        assertEq(JSON.stringify(h.live()), '[]')
        // a function's length is its count of parameters
        assertEq(run('lengthOf', 1), 2)
        // a loop that calls a function of the IR heap
        assertEq(run('callLocal', 100), 4950)
        assertEq(JSON.stringify(h.live()), '[]')
        // a function constant, made at init, survives the recount that the host's recover runs after a caught throw
        assertEq(run('callInc', 1), 2)
        let threw = false
        try { run('fail', undefined) } catch { threw = true }
        assert(threw)
        assert(h.has_thrown() !== 0)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(run('callInc', 2), 3)
        // a function of the IR heap in a result is the IR's own, which the host borrows until it gives the result
        // back, and keeps past that with a root entry (no-Rust 7c2b, host-boundary-inventory.md D4)
        const escapedOwner = /** @type {(a: bigint) => bigint} */ (exports.escape)(h.own('abcdefgh'))
        const borrowed = /** @type {readonly ((x: unknown) => unknown)[]} */ (h.take(escapedOwner))
        assertEq(borrowed.length, 1)
        assertEq(borrowed[0]('ijklmnop'), 'abcdefghabcdefghijklmnop')
        assertEq(borrowed[0].length, 1)
        const escaped = keepFunction(borrowed[0])
        h.imports.drop(escapedOwner)
        /** What `f` throws, or `none`. @type {(f: () => unknown) => unknown} */
        const thrownBy = f => { try { f(); return 'none' } catch (e) { return e } }
        assertEq(thrownBy(() => borrowed[0]('x')), 'fjs:l0 host: a call of an IR function past its borrow: keep it while it is borrowed')
        assertEq(thrownBy(() => keepFunction(borrowed[0])), 'fjs:l0 host: keep of an IR function past its borrow')
        assertEq(escaped('ijklmnop'), 'abcdefghabcdefghijklmnop')
        // a function that the host keeps past the export is still callable after a caught throw's recover, which
        // revokes only what the abandoned call took (no-Rust 7b2, witness 3 of host-boundary-inventory.md): its root
        // entry keeps it
        h.keep()
        let later = false
        try { run('fail', undefined) } catch { later = true }
        assert(later)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(escaped('qr'), 'abcdefghabcdefghqr')
        // a kept function keeps the host's values that its frame reaches, at any depth, so a caught throw's recover
        // leaves them, and its release gives them back (Codex P1 on #4515)
        const captured = h.own(() => 42)
        const captureOwner = /** @type {(a: bigint) => bigint} */ (exports.capture)(captured)
        const keptCapture = keepFunction(/** @type {readonly unknown[]} */ (h.take(captureOwner))[0])
        h.imports.drop(captured)
        h.imports.drop(captureOwner)
        assertEq(JSON.stringify(keptCapture()), '[42,[null]]')
        let threwAgain = false
        try { run('fail', undefined) } catch { threwAgain = true }
        assert(threwAgain)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(JSON.stringify(keptCapture()), '[42,[null]]')
        keptCapture.release()
        // a result that the host still owns pins the host's values that it reaches the same way, until its last drop
        // (Codex P1 on #4515, second round)
        const capturedOnce = h.own(() => 7)
        const heldOwner = /** @type {(a: bigint) => bigint} */ (exports.capture)(capturedOnce)
        const heldCapture = /** @type {() => unknown} */ (/** @type {readonly unknown[]} */ (h.take(heldOwner))[0])
        h.imports.drop(capturedOnce)
        assertEq(JSON.stringify(heldCapture()), '[7,[null]]')
        let threwThird = false
        try { run('fail', undefined) } catch { threwThird = true }
        assert(threwThird)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(JSON.stringify(heldCapture()), '[7,[null]]')
        h.imports.drop(heldOwner)
        // a result and a kept function that reach the same frame pin the host's value that it holds once, as the frame
        // holds it once, so a recover after a caught throw gives back the count the call abandoned (Codex P2 on #4515)
        const liveBefore = h.live().map(([k, c]) => `${k}:${c}`).join()
        const throwing = h.own(() => { throw 'ouch' })
        const sharedOwner = /** @type {(a: bigint) => bigint} */ (exports.capture)(throwing)
        const keptShared = keepFunction(/** @type {readonly unknown[]} */ (h.take(sharedOwner))[0])
        h.imports.drop(throwing)
        assertEq(thrownBy(() => keptShared()), 'ouch')
        h.recover()
        h.imports.drop(sharedOwner)
        keptShared.release()
        assertEq(h.live().map(([k, c]) => `${k}:${c}`).join(), liveBefore)
        // a function of the IR heap in the answer of a kept function is the IR's own, tied to the function that
        // answered, not a host copy that the call made: a caught throw's recover after the call leaves it (Codex P2 on
        // #4515, second round)
        const nestOwner = /** @type {(a: bigint) => bigint} */ (exports.nest)(h.own(42))
        const keptNest = keepFunction(/** @type {readonly (() => () => unknown)[]} */ (h.take(nestOwner))[0])
        h.imports.drop(nestOwner)
        assertEq(/** @type {() => unknown} */ (keptNest())(), 42)
        let nestThrew = false
        try { run('fail', undefined) } catch { nestThrew = true }
        assert(nestThrew)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(/** @type {() => unknown} */ (keptNest())(), 42)
        keptNest.release()
        // admitted again, it is the same function of the IR heap, not a host's function around it; released, it is
        // refused
        const [handedBack] = admitHostObjects(exports, h.own, [escaped], { drop: h.imports.drop, memory: h.imports.memory })
        assert(isIrFunctionBits(handedBack.box))
        const sameOwner = /** @type {(f: bigint, a: bigint) => bigint} */ (exports.callShared)(handedBack.box, h.own('x'))
        assertEq(h.take(sameOwner), 'abcdefghabcdefghx')
        h.imports.drop(sameOwner)
        dropAdmitted(exports, h.imports.drop, handedBack)
        escaped.release()
        assertEq(thrownBy(() => escaped('qr')), 'fjs:l0 host: a call of an IR function after its release')
        assertEq(thrownBy(() => escaped.release()), 'fjs:l0 host: a release of an IR function after its release')
        // a function of the IR's in what a function of the IR's answers is the IR's own, borrowed as long as the
        // function that answered it: until the host gives back the result that it came in, or releases the kept
        // function (no-Rust 7e5)
        const curryArg = h.own('a')
        const curryOwner = /** @type {(a: bigint) => bigint} */ (exports.curry)(curryArg)
        h.imports.drop(curryArg)
        const curried = /** @type {readonly ((x: unknown) => readonly ((x: unknown) => unknown)[])[]} */ (h.take(curryOwner))
        const answered = curried[0]('b')
        assert(isIrFunction(answered[0]))
        assertEq(answered[0]('c'), 'abc')
        const keptCurried = keepFunction(curried[0])
        h.imports.drop(curryOwner)
        assertEq(thrownBy(() => answered[0]('c')), 'fjs:l0 host: a call of an IR function past its borrow: keep it while it is borrowed')
        const answeredKept = /** @type {readonly ((x: unknown) => unknown)[]} */ (keptCurried('d'))
        assert(isIrFunction(answeredKept[0]))
        // the result that it came in is held by a root entry that no call owns, so a caught throw's recover keeps it
        h.keep()
        let thrownLater = false
        try { run('fail', undefined) } catch { thrownLater = true }
        assert(thrownLater)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(answeredKept[0]('e'), 'ade')
        keptCurried.release()
        assertEq(thrownBy(() => answeredKept[0]('e')), 'fjs:l0 host: a call of an IR function past its borrow: keep it while it is borrowed')
        // the host's own values that a held answer reaches are pinned with it until its scope ends, so a caught
        // throw's recover leaves a host function that the answered function captured (Codex P1 on #4552)
        const wrapOwner = /** @type {() => bigint} */ (exports.wrap)()
        const keptWrap = keepFunction(/** @type {readonly unknown[]} */ (h.take(wrapOwner))[0])
        h.imports.drop(wrapOwner)
        const wrapped = /** @type {readonly ((x: unknown) => unknown)[]} */ (keptWrap((/** @type {number} */ x) => x + 1))
        assertEq(wrapped[0](1), 2)
        let thrownWrap = false
        try { run('fail', undefined) } catch { thrownWrap = true }
        assert(thrownWrap)
        h.imports.drop(h.thrown())
        h.recover()
        assertEq(wrapped[0](2), 3)
        keptWrap.release()
        // a function crosses as one copy, which it keeps, so it is the same as itself after the crossing
        const both = /** @type {readonly unknown[]} */ (run('same', 1))
        assert(both[0] === both[1])
    },
})
