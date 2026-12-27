/**
 * The import budget of the runtime written in the IR: for each benchmark
 * program, the functions of NaNVM's ABI, `fjs:l0` and `fjs:l1-native`, that
 * it still calls, once it is lowered and linked as a program is. The proof
 * runs each program on the JavaScript host, whose imports have the contract names,
 * records every import that the program calls, from its `init` to its
 * result, and refuses both a call that the budget leaves out and a name in
 * the budget that the program no longer calls. So the budget only moves
 * when the runtime does, and each step towards a runtime with no Rust
 * ([no-rust.md](../../../doc/sasha-gil/ir/no-rust.md)) shrinks it here. The
 * effect is the run on the host's WebAssembly engine, through its imports.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 *
 * @import { Module } from '../types.ts'
 */

import { readFileSync } from 'node:fs'
import { assertEq, assertOk } from '../../asserts/module.f.js'
import { write } from '../../media/wasm/binary/write/module.f.js'
import { lower } from '../from_fast/module.f.js'
import { errorTable } from '../from_fast/link/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../from_fast/testlib.f.js'
import { readL1 } from '../from_fast/bundle/module.mjs'
import { admitHostObjects, contractFactory, jsHost, dropAdmitted, keepFunction } from '../host/js/module.mjs'
import { jsTestHost } from '../host/js/test/module.mjs'
import { loadAdmitting, loadProgram } from '../l0/host/load.mjs'
import { lifetime } from '../lifetime/module.f.js'
import { emitB } from '../runtime/string/short.f.js'
import { emit } from '../wasm/module.f.js'
import { print } from '../print/module.f.js'
import { layoutOf } from '../wasm/testlib.mjs'
import { thrown } from '../wasm/proof.mjs'
import * as programs from './programs.f.js'
import { ownedReadyOf, readyOf, wasmChecked } from '../pipeline/module.f.js'

/** What the WASM emitter reads of a module that has its own `dup` and `drop`. */
const ownedWasm = ownedReadyOf(wasmChecked)

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

/**
 * The imports that the module may call before any program runs, while its
 * start function and `init` build its literals and constants, sorted by name.
 * `l0.<name>` is a function of `fjs:l0`, and `native.<name>` one of
 * `fjs:l1-native`.
 *
 * @type {readonly string[]}
 */
const initBudget = []

/**
 * Each program, its arguments, and its budget: the imports that a call of
 * it may make, sorted by name. An empty budget is a program that runs with no
 * Rust.
 *
 * @type {readonly (readonly [keyof typeof programs, readonly unknown[], readonly string[]])[]}
 */
const budgets = [
    ['sumTo', [10_000], []],
    ['sumToAny', [10_000], []],
    ['fib', [70], []],
    ['readFields', [{ x: 2, y: 3 }, 10_000], []],
    // a host callee borrows the IR array of its arguments and reads it through exports (no-Rust 7b1): only the call
    ['callMany', [(/** @type {number} */ a, /** @type {number} */ b) => a + b, 1_000], ['l0.fn_call']],
    // function values in the IR heap by default: a function that the program makes calls no Rust
    ['callLocal', [1_000], []],
    ['shortOps', ['a', 10_000], []],
    ['repeat', [1_000, ''], []],
    // containers in the IR heap by default: its arrays, objects and long strings call no Rust
    ['longArray', [64, 'ab'], []],
    // short bigints stay IR-only at export: never-cross short results (B2a)
    ['bigSum', [1_000n, 1n], []],
]

/** L1 lowered from its files over `runtime`. @type {(runtime: Parameters<typeof lower>[1]) => Module} */
const lowerL1 = runtime => {
    const { fast, imports } = assertOk(readL1())
    return assertOk(lower(l1Whole, runtime)(fast, imports))
}

/** The module that the lowering makes of a file's text, with the types of `table`. @type {(url: URL, table: Parameters<typeof lower>[0], runtime: Parameters<typeof lower>[1]) => Module} */
const fromText = (url, table, runtime) => {
    const { fast, imports } = assertOk(sourceOf(readFileSync(url, 'utf8')))
    return assertOk(lower(table, runtime)(fast, imports))
}

const here = (/** @type {string} */ path) => new URL(path, import.meta.url)

/** The programs, lowered with the runtime's options `more` over L1 that builds arrays of the IR heap, and linked with the bodies of L1 that they reach. @type {(more: { readonly functions?: boolean }) => Module} */
const loweredWith = more => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const runtime = /** @type {const} */ ({ ...l1Runtime(errors), l1: lowerL1(l1Runtime(errors)), ...more })
    return assertOk(lifetime(fromText(here('./programs.f.js'), {}, runtime)))
}

/** {@link loweredWith}, checked and compiled, as a debug build where `reasons` is `true` (host-contract.md R8). @type {(more: { readonly functions?: boolean }, reasons?: boolean) => WebAssembly.Module} */
const compiledWith = (more, reasons = false) => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(ownedWasm(loweredWith(more))), true, reasons))))

/**
 * `imports` where each function whose name, under `prefix`, `refused`
 * holds throws `called <prefix>.<name>` in place of its answer: a budget
 * is observed by what a run refuses, with no record kept apart from the
 * instance (fjs/AGENTS.md §3.1).
 *
 * @type {(prefix: string, imports: object, refused: (name: string) => boolean) => WebAssembly.ModuleImports}
 */
const refusing = (prefix, imports, refused) => Object.fromEntries(Object.entries(imports).map(([k, f]) => [k,
    typeof f !== 'function' || !refused(`${prefix}.${k}`) ? f : () => { throw `called ${prefix}.${k}` }]))

/**
 * A run of the program `name` on `args`, on an instance of `compiled`
 * whose imports refuse what `refused` holds: what JavaScript answers is
 * checked, and the run answers `ok`, or the text of what it threw.
 * Admission of the arguments before the call, and their release after,
 * run on the same instance.
 *
 * @type {(compiled: WebAssembly.Module, name: keyof typeof programs, args: readonly unknown[], refused: (name: string) => boolean) => string}
 */
const runRefusing = (compiled, name, args, refused) => {
    const { data, scratch, entries } = layoutOf(compiled)
    const h = jsTestHost([], data, entries, emitB, scratch)
    const { exports } = new WebAssembly.Instance(compiled, {
        'fjs:host': refusing('l0', h.imports, refused),
    })
    h.bind?.(exports)
    try {
        if (typeof exports.init === 'function') { exports.init() }
        const first = admitHostObjects(exports, h.own, args, { drop: h.imports.drop, memory: h.imports.memory })
        h.keep()
        const r = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])(...first.map(a => a.box))
        const got = h.take(r)
        h.imports.drop(r)
        for (const a of first) { dropAdmitted(exports, h.imports.drop, a) }
        assertEq(got, /** @type {(...xs: unknown[]) => unknown} */ (programs[name])(...args))
        return 'ok'
    } catch (e) {
        return String(e)
    }
}

/**
 * Each program of `list`, run on `compiled`, calls what its budget lists
 * and nothing more: `init` runs with every import refused (its budget,
 * {@link initBudget}, is empty), a run with every import outside the
 * budget refused answers what JavaScript answers, and a run with any one
 * import of the budget refused throws that the import was called.
 *
 * @type {(compiled: WebAssembly.Module, list: typeof budgets) => void}
 */
const within = (compiled, list) => {
    assertEq(initBudget.length, 0)
    const { data, scratch, entries } = layoutOf(compiled)
    const h = jsTestHost([], data, entries, emitB, scratch)
    const { exports } = new WebAssembly.Instance(compiled, {
        'fjs:host': refusing('l0', h.imports, () => true),
    })
    if (typeof exports.init === 'function') { exports.init() }
    for (const [name, args, budget] of list) {
        assertEq(`${name}: ${runRefusing(compiled, name, args, k => !budget.includes(k))}`, `${name}: ok`)
        for (const k of budget) {
            assertEq(`${name}: ${runRefusing(compiled, name, args, j => j === k)}`, `${name}: called ${k}`)
        }
    }
}

/**
 * The functions that the programs import, all of them, by interface ABI
 * and name: a module imports only the functions of an interface that it
 * reaches (no-Rust 7d1), so this is what step 7 has left to retire: since
 * S2 step 2b only the host's references (`fn_dup`, `fn_drop`) and its
 * functions (`fn_length`, `fn_call`, `fn_text`), which are host capabilities. The
 * memory, the table and their bases are the loader's, which stay.
 *
 * @type {readonly string[]}
 */
const staticImports = [
    'fjs:host.fn_dup', 'fjs:host.fn_drop',
    'fjs:host.fn_length', 'fjs:host.fn_call', 'fjs:host.fn_text',
    'fjs:host.memory', 'fjs:host.table', 'fjs:host.data_base', 'fjs:host.table_base',
]

/**
 * The calls of NaNVM's builders, as the printed IR spells them, that no
 * body of L1's makes once L1 builds arrays of the IR heap (no-Rust 7d3).
 *
 * @type {readonly string[]}
 */
const nanvmBuilders = ['Containers.begin_array(', 'Containers.begin_object(', 'Containers.push(', 'Containers.push_property(', 'Containers.seal(', 'Units.make_string(']

/**
 * Programs for the exit test that the benchmark leaves out: a callback of
 * the host's, a function of the IR's that the host calls, and a throw.
 */
const exitText = [
    '/** @type {(f: any, x: any) => any} */',
    'export const apply = (f, x) => f(x)',
    '/** @type {(a: any) => any} */',
    'export const adder = a => (/** @type {any} */ b) => a + b',
    '/** @type {(x: any) => any} */',
    'export const fail = x => x.y',
].join('\n')

/** {@link exitText}, lowered and linked as the benchmark programs are, checked and compiled. @type {() => WebAssembly.Module} */
const exitCompiled = () => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const runtime = /** @type {const} */ ({ ...l1Runtime(errors), l1: lowerL1(l1Runtime(errors)) })
    const { fast, imports } = assertOk(sourceOf(exitText))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(assertOk(lower({}, runtime)(fast, imports))))))))
}

/**
 * A JavaScript host of the loader's whose imports that `compiled` takes refuse
 * every call until `open` lets the names of a budget through: the loader's
 * start-up and admission run with every import refused. The host's own
 * use of its functions (`drop` of a result it read) is not the program's.
 *
 * @type {(compiled: WebAssembly.Module) => { readonly factory: Parameters<typeof loadProgram>[0], readonly open: (budget: readonly string[]) => void }}
 */
const gated = compiled => {
    const taken = WebAssembly.Module.imports(compiled).map(i => `l0.${i.name}`)
    /** @type {readonly string[]} */
    let allowed = []
    return {
        factory: (values, { data, scratch, entries }) => {
            const h = contractFactory(emitB)(values, { data, entries, scratch })
            /** @type {(k: string, f: unknown) => unknown} */
            const gate = (k, f) => typeof f !== 'function' || !taken.includes(`l0.${k}`) ? f : (/** @type {readonly unknown[]} */ ...xs) => {
                // a call outside the open budget is refused
                assertEq(`called l0.${k}: ${allowed.includes(`l0.${k}`)}`, `called l0.${k}: true`)
                return f(...xs)
            }
            return { ...h, imports: /** @type {typeof h.imports} */ (Object.fromEntries(Object.entries(h.imports).map(([k, f]) => [k, gate(k, f)]))) }
        },
        open: budget => { allowed = budget },
    }
}

/**
 * The exit test of [no-rust.md](../../../doc/sasha-gil/ir/no-rust.md):
 * each default program is loaded and run by the JavaScript loader with no
 * Rust module, its start-up and the admission of its inputs call no
 * import, a call of it calls only what its budget lists, and the host
 * reads its result.
 *
 * @type {(compiled: WebAssembly.Module) => void}
 */
const exitRun = compiled => {
    // every import is the loader's: `fjs:host`, which the contract host provides; no L0 view row and no `fjs:l1-native` row is left
    const names = Object.keys(jsHost().imports)
    assertEq(WebAssembly.Module.imports(compiled).filter(i => i.module !== 'fjs:host' || !names.includes(i.name)).map(i => `${i.module}.${i.name}`).join(), '')
    for (const [name, args, budget] of budgets) {
        const { factory, open } = gated(compiled)
        const { exports, host, first, release } = loadAdmitting(factory)(compiled, args)
        open(budget)
        const r = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])(...first)
        open([])
        assertEq(host.take(r), /** @type {(...xs: unknown[]) => unknown} */ (programs[name])(...args))
        host.drop(r)
        release()
    }
}

export const proof = {
    exit: () => exitRun(compiledWith({})),
    // a debug build runs the programs as a release build does, and a trap of it reads as its site (host-contract.md R8)
    debugReasons: () => {
        const compiled = compiledWith({}, true)
        exitRun(compiled)
        const { exports, trapped } = loadAdmitting(contractFactory())(compiled, [])
        // bits of a string's tag over no block: String's `length` refuses them as no value
        const e = trapped(thrown(() => /** @type {(x: bigint) => bigint} */ (exports.sumToAny)(0xFFF9_0000_0000_0008n)))
        assertEq(e instanceof WebAssembly.RuntimeError && e.message, 'string.length: not a value')
        // a trap whose reason was read reads as the engine's next time
        assertEq(trapped(e), e)
    },
    // callbacks both ways, a throw and the recovery after it, on the loader's host with no Rust module
    exitBoundary: () => {
        const compiled = exitCompiled()
        const { factory, open } = gated(compiled)
        const { exports, host } = loadProgram(factory)(compiled)
        /** @type {(name: string) => (...xs: readonly bigint[]) => bigint} */
        const f = name => /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])
        // a function of the host's that the program calls
        open(['l0.fn_call'])
        const g = host.own((/** @type {number} */ x) => x * 2)
        const r = f('apply')(g, host.own(21))
        host.drop(g)
        open([])
        assertEq(host.take(r), 42)
        host.drop(r)
        // a function of the IR's that the host calls, then keeps past the result
        const a = f('adder')(host.own(2))
        const added = keepFunction(/** @type {(b: number) => number} */ (host.take(a)))
        host.drop(a)
        assertEq(added(3), 5)
        // a throw reaches the host, which takes the thrown value and recovers; the kept function still works
        /** @type {unknown} */
        let thrown = null
        try { f('fail')(host.own(undefined)) } catch (e) { thrown = e }
        assertEq(thrown instanceof WebAssembly.RuntimeError, true)
        assertEq(host.has_thrown(), 1)
        // the host takes the thrown value of the IR as it is and reads it, with no import (S2)
        const t = host.thrown()
        assertEq(String(host.take(t)).includes('TypeError'), true)
        host.drop(t)
        host.recover()
        assertEq(added(4), 6)
        added.release()
    },
    budget: () => within(compiledWith({}), budgets),
    // L1's bodies build arrays of the IR heap, as the program's do (no-Rust 7d3): none calls NaNVM's builders.
    l1Builders: () => assertEq(loweredWith({}).functions
        .filter(([k, f]) => k.startsWith('l1.') && nanvmBuilders.some(c => print({ imports: [], constants: [], functions: [[k, f]], exports: [] }).includes(c)))
        .map(([k]) => k).join(), ''),
    imports: () => assertEq(WebAssembly.Module.imports(compiledWith({})).map(i => `${i.module}.${i.name}`).join(' '), staticImports.join(' ')),
}
