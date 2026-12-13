/**
 * The import budget of the runtime written in the IR: for each benchmark
 * program, the functions of NaNVM's ABI, `fjs:l0` and `fjs:l1-native`, that
 * it still calls, once it is lowered and linked as a program is. The proof
 * runs each program on the counting host, whose imports have NaNVM's names,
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
import { check } from '../check/module.f.js'
import { lower } from '../from_fast/module.f.js'
import { errorTable } from '../from_fast/link/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../from_fast/testlib.f.js'
import { admitHostObjects, counting, dropAdmitted, keepFunction } from '../l0/host/count/module.mjs'
import { load, loadAdmitting } from '../l0/host/load.mjs'
import { lifetime } from '../lifetime/module.f.js'
import { emitB } from '../runtime/string/short.f.js'
import { host as nativeHost } from '../native/host/module.mjs'
import { emit } from '../wasm/module.f.js'
import { print } from '../print/module.f.js'
import { layoutOf } from '../wasm/testlib.mjs'
import * as programs from './programs.f.js'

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
    ['callMany', [(/** @type {number} */ a, /** @type {number} */ b) => a + b, 1_000], ['l0.call']],
    // function values in the IR heap by default: a function that the program makes calls no Rust
    ['callLocal', [1_000], []],
    ['shortOps', ['a', 10_000], []],
    ['repeat', [1_000, ''], []],
    // containers in the IR heap by default: its arrays, objects and long strings call no Rust
    ['longArray', [64, 'ab'], []],
    // short bigints stay IR-only at export: never-cross short results (B2a)
    ['bigSum', [1_000n, 1n], []],
]

/**
 * The budgets behind `functions: false`
 * ([functions.md](../../../doc/sasha-gil/ir/functions.md)), where a
 * function that the program makes stays NaNVM's, as before the switch:
 * `callLocal` makes, calls and reads it through NaNVM, and `callMany` is
 * the same either way.
 *
 * @type {readonly (readonly [keyof typeof programs, readonly unknown[], readonly string[]])[]}
 */
const functionBudgets = [
    ['callLocal', [1_000], ['l0.begin_array', 'l0.call', 'l0.drop_ref', 'l0.dup_ref', 'l0.item', 'l0.length', 'l0.make_function', 'l0.push', 'l0.seal']],
    ['callMany', [(/** @type {number} */ a, /** @type {number} */ b) => a + b, 1_000], ['l0.begin_array', 'l0.call', 'l0.drop_ref', 'l0.dup_ref', 'l0.push', 'l0.seal']],
]

/** The module that the lowering makes of a file's text, with the types of `table`. @type {(url: URL, table: Parameters<typeof lower>[0], runtime: Parameters<typeof lower>[1]) => Module} */
const fromText = (url, table, runtime) => {
    const { fast, imports } = assertOk(sourceOf(readFileSync(url, 'utf8')))
    return assertOk(lower(table, runtime)(fast, imports))
}

const here = (/** @type {string} */ path) => new URL(path, import.meta.url)

/** The programs, lowered with the runtime's options `more` over L1 that builds arrays of the IR heap, and linked with the bodies of L1 that they reach. @type {(more: { readonly functions?: boolean }) => Module} */
const loweredWith = more => {
    const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('../../wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))
    const runtime = /** @type {const} */ ({ ...l1Runtime(errors), l1: fromText(here('../../wasm/runtime/l1/module.f.js'), l1Whole, { ...l1Runtime(errors), containers: true }), ...more })
    return assertOk(lifetime(fromText(here('./programs.f.js'), {}, runtime)))
}

/** {@link loweredWith}, checked and compiled. @type {(more: { readonly functions?: boolean }) => WebAssembly.Module} */
const compiledWith = more => new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(loweredWith(more)))))))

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
    const h = counting([], data, entries, emitB, scratch)
    const { exports } = new WebAssembly.Instance(compiled, {
        'fjs:l0': refusing('l0', h.imports, refused),
        'fjs:l1-native': refusing('native', nativeHost(h.read, h.made ?? h.own, h.fail), refused),
    })
    h.bind?.(exports)
    try {
        if (typeof exports.init === 'function') { exports.init() }
        const first = admitHostObjects(exports, h.own, args, { drop: h.imports.drop, memory: h.imports.memory })
        h.keep()
        const r = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])(...first.map(a => a.box))
        const got = h.read(r)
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
    const h = counting([], data, entries, emitB, scratch)
    const { exports } = new WebAssembly.Instance(compiled, {
        'fjs:l0': refusing('l0', h.imports, () => true),
        'fjs:l1-native': refusing('native', nativeHost(h.read, h.made ?? h.own, h.fail), () => true),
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
 * reaches (no-Rust 7d1), so this is what step 7 has left to retire. The
 * memory, the table and their bases are the loader's, which stay.
 *
 * @type {readonly string[]}
 */
const staticImports = [
    'fjs:l0.make_string', 'fjs:l0.dup_ref', 'fjs:l0.drop_ref',
    'fjs:l0.make_bigint',
    'fjs:l0.length', 'fjs:l0.item', 'fjs:l0.find',
    'fjs:l0.begin_array', 'fjs:l0.begin_object', 'fjs:l0.push', 'fjs:l0.push_property', 'fjs:l0.seal', 'fjs:l0.join', 'fjs:l0.key',
    'fjs:l0.length', 'fjs:l0.make_function', 'fjs:l0.call', 'fjs:l0.text',
    'fjs:l0.memory', 'fjs:l0.table', 'fjs:l0.data_base', 'fjs:l0.table_base',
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
    const runtime = /** @type {const} */ ({ ...l1Runtime(errors), l1: fromText(here('../../wasm/runtime/l1/module.f.js'), l1Whole, { ...l1Runtime(errors), containers: true }) })
    const { fast, imports } = assertOk(sourceOf(exitText))
    return new WebAssembly.Module(new Uint8Array(write(emit(assertOk(check(assertOk(lifetime(assertOk(lower({}, runtime)(fast, imports))))))))))
}

/**
 * A counting host of the loader's whose imports that `compiled` takes refuse
 * every call until `open` lets the names of a budget through: the loader's
 * start-up and admission run with every import refused. The host's own
 * use of its functions (`drop` of a result it read) is not the program's.
 *
 * @type {(compiled: WebAssembly.Module) => { readonly factory: Parameters<typeof load>[0], readonly open: (budget: readonly string[]) => void }}
 */
const gated = compiled => {
    const taken = WebAssembly.Module.imports(compiled).map(i => `l0.${i.name}`)
    /** @type {readonly string[]} */
    let allowed = []
    return {
        factory: (values, { data, scratch, entries }) => {
            const h = counting(values, data, entries, emitB, scratch)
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
    // every import is the loader's: `fjs:l0`, which the counting host provides; no `fjs:l1-native` row is left
    const names = Object.keys(counting([]).imports)
    assertEq(WebAssembly.Module.imports(compiled).filter(i => i.module !== 'fjs:l0' || !names.includes(i.name)).map(i => `${i.module}.${i.name}`).join(), '')
    for (const [name, args, budget] of budgets) {
        const { factory, open } = gated(compiled)
        const { exports, host, first, release } = loadAdmitting(factory)(compiled, args)
        open(budget)
        const r = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])(...first)
        open([])
        assertEq(host.read(r), /** @type {(...xs: unknown[]) => unknown} */ (programs[name])(...args))
        host.imports.drop(r)
        release()
    }
}

export const proof = {
    exit: () => exitRun(compiledWith({})),
    // callbacks both ways, a throw and the recovery after it, on the loader's host with no Rust module
    exitBoundary: () => {
        const compiled = exitCompiled()
        const { factory, open } = gated(compiled)
        const { exports, host } = load(factory)(compiled)
        /** @type {(name: string) => (...xs: readonly bigint[]) => bigint} */
        const f = name => /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])
        // a function of the host's that the program calls
        open(['l0.call'])
        const g = host.own((/** @type {number} */ x) => x * 2)
        const r = f('apply')(g, host.own(21))
        host.imports.drop(g)
        open([])
        assertEq(host.read(r), 42)
        host.imports.drop(r)
        // a function of the IR's that the host calls, then keeps past the result
        const a = f('adder')(host.own(2))
        const added = keepFunction(/** @type {(b: number) => number} */ (host.read(a)))
        host.imports.drop(a)
        assertEq(added(3), 5)
        // a throw reaches the host, which takes the thrown value and recovers; the kept function still works
        /** @type {unknown} */
        let thrown = null
        try { f('fail')(host.own(undefined)) } catch (e) { thrown = e }
        assertEq(thrown instanceof WebAssembly.RuntimeError, true)
        assertEq(host.has_thrown(), 1)
        // the host takes the thrown value through `any.host_value`, which still crosses its long string with
        // `make_string` (`nanvm_item`): the one import a throw calls, which S2 step 2 of the post-step-7 plan removes
        open(['l0.make_string'])
        const t = host.thrown()
        open([])
        assertEq(String(host.read(t)).includes('TypeError'), true)
        host.imports.drop(t)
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
    // function values in NaNVM, as before the switch
    functions: () => within(compiledWith({ functions: false }), functionBudgets),
}
