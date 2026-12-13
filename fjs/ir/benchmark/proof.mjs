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
import { admitHostObjects, counting, dropAdmitted } from '../l0/host/count/module.mjs'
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

/** Each function of `imports` wrapped to add its name, under `prefix`, to the set that `into` gives at the time of the call, or left alone while `into` is null (host admission). @type {(prefix: string, imports: object, into: () => Set<string> | null) => WebAssembly.ModuleImports} */
const recorded = (prefix, imports, into) => Object.fromEntries(Object.entries(imports).map(([k, f]) => [k,
    typeof f !== 'function' ? f : (/** @type {unknown[]} */ ...xs) => {
        const set = into()
        if (set !== null) { set.add(`${prefix}.${k}`) }
        return f(...xs)
    }]))

/**
 * The imports that `compiled` calls before the program `name` runs, and
 * those that a call of it on `args` makes up to its result, each sorted by name,
 * after it answers what JavaScript answers.
 *
 * @type {(compiled: WebAssembly.Module, name: keyof typeof programs, args: readonly unknown[]) => { readonly init: readonly string[], readonly run: readonly string[] }}
 */
const calls = (compiled, name, args) => {
    const { data, scratch, entries } = layoutOf(compiled)
    // Values are owned after init, so a host object can be admitted into the IR heap.
    const h = counting([], data, entries, emitB, scratch)
    const init = new Set()
    const run = new Set()
    /** @type {Set<string> | null} */
    let phase = init
    const into = () => phase
    const { exports } = new WebAssembly.Instance(compiled, {
        'fjs:l0': recorded('l0', h.imports, into),
        'fjs:l1-native': recorded('native', nativeHost(h.read, h.made ?? h.own, h.fail), into),
    })
    h.bind?.(exports)
    if (typeof exports.init === 'function') { exports.init() }
    // Host objects at entry: admit before the export, outside the program's run budget.
    phase = null
    const first = admitHostObjects(exports, h.own, args, { drop: h.imports.drop, memory: h.imports.memory })
    h.keep()
    phase = run
    const r = /** @type {(...xs: readonly bigint[]) => bigint} */ (exports[name])(...first.map(a => a.box))
    const got = h.read(r)
    h.imports.drop(r)
    // the admitted arguments, released outside the run budget
    phase = null
    for (const a of first) { dropAdmitted(exports, h.imports.drop, a) }
    assertEq(got, /** @type {(...xs: unknown[]) => unknown} */ (programs[name])(...args))
    return { init: [...init].sort(), run: [...run].sort() }
}

/** What `got` calls outside `budget`, and what `budget` lists that `got` no longer calls, as one line. @type {(what: string, got: readonly string[], budget: readonly string[]) => string} */
const against = (what, got, budget) =>
    `${what}: calls outside its budget [${got.filter(k => !budget.includes(k))}], no longer calls [${budget.filter(k => !got.includes(k))}]`

/** Each program of `list`, run on `compiled`, calls what its budget lists and nothing more. @type {(compiled: WebAssembly.Module, list: typeof budgets) => void} */
const within = (compiled, list) => {
    for (const [name, args, budget] of list) {
        const { init, run } = calls(compiled, name, args)
        assertEq(against('init', init, initBudget), against('init', initBudget, initBudget))
        assertEq(against(name, run, budget), against(name, budget, budget))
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
    'fjs:l0.make_bigint', 'fjs:l0.sign', 'fjs:l0.read_words', 'fjs:l0.scratch',
    'fjs:l0.length', 'fjs:l0.unit', 'fjs:l0.from_unit', 'fjs:l0.concat', 'fjs:l0.substring',
    'fjs:l0.length', 'fjs:l0.length', 'fjs:l0.item', 'fjs:l0.find',
    'fjs:l0.begin_array', 'fjs:l0.begin_object', 'fjs:l0.push', 'fjs:l0.push_property', 'fjs:l0.seal', 'fjs:l0.join', 'fjs:l0.key',
    'fjs:l0.length', 'fjs:l0.make_function', 'fjs:l0.call', 'fjs:l0.text',
    'fjs:l1-native.bigintLess',
    'fjs:l0.memory', 'fjs:l0.table', 'fjs:l0.data_base', 'fjs:l0.table_base',
]

/**
 * The calls of NaNVM's builders, as the printed IR spells them, that no
 * body of L1's makes once L1 builds arrays of the IR heap (no-Rust 7d3).
 *
 * @type {readonly string[]}
 */
const nanvmBuilders = ['Containers.begin_array(', 'Containers.begin_object(', 'Containers.push(', 'Containers.push_property(', 'Containers.seal(', 'Units.make_string(']

export const proof = {
    budget: () => within(compiledWith({}), budgets),
    // L1's bodies build arrays of the IR heap, as the program's do (no-Rust 7d3): none calls NaNVM's builders.
    l1Builders: () => assertEq(loweredWith({}).functions
        .filter(([k, f]) => k.startsWith('l1.') && nanvmBuilders.some(c => print({ imports: [], constants: [], functions: [[k, f]], exports: [] }).includes(c)))
        .map(([k]) => k).join(), ''),
    imports: () => assertEq(WebAssembly.Module.imports(compiledWith({})).map(i => `${i.module}.${i.name}`).join(' '), staticImports.join(' ')),
    // function values in NaNVM, as before the switch
    functions: () => within(compiledWith({ functions: false }), functionBudgets),
}
