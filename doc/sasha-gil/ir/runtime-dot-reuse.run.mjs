/**
 * @module
 *
 * Runs every runtime.dot reuse witness on the interpreter and on WASM.
 * From the repository root: `./dev.sh node doc/sasha-gil/ir/runtime-dot-reuse.run.mjs`
 * Optional argument: one witness file name, such as `opt-map.f.js`.
 * See runtime-dot-reuse.md, Reproduction.
 *
 * @import { Exp } from '../../../fjs/edag/types.ts'
 * @import { Block } from '../../../fjs/js/ast/types.ts'
 * @import { Value, Values, Object as HostObject } from '../../../fjs/edag/host/types.ts'
 * @import { ValueResult } from '../../../fjs/edag/host/call/types.ts'
 * @import { ContractHost } from '../../../fjs/ir/l0/host/types.ts'
 * @import { Analysis } from '../../../fjs/edag/analysis/types.ts'
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runNodeEffect } from '../../../fjs/effects/node/module.mjs'
import { resolve } from '../../../fjs/compiler/edag/module.f.js'
import { toFast } from '../../../fjs/edag/to_fast/module.f.js'
import { analysis } from '../../../fjs/edag/analysis/module.f.js'
import { memo, invokeWith } from '../../../fjs/edag/host/memo/module.f.js'
import { read } from '../../../fjs/edag/host/property/module.f.js'
import { call } from '../../../fjs/edag/host/call/module.f.js'
import { vm } from '../../../fjs/edag/host/amnesia/module.f.js'
import { toData } from '../../../fjs/edag/host/module.f.js'
import runtimeEdag from '../../../fjs/js/runtime/gen.edag.js'
import { lowerMade, lower } from '../../../fjs/ir/from_fast/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../../../fjs/ir/from_fast/testlib.f.js'
import { errorTable } from '../../../fjs/ir/from_fast/link/module.f.js'
import { chainOf, staged, wasmChecked } from '../../../fjs/ir/pipeline/module.f.js'
import { emit } from '../../../fjs/ir/wasm/module.f.js'
import { write } from '../../../fjs/media/wasm/binary/write/module.f.js'
import { readL1 } from '../../../fjs/ir/from_fast/bundle/module.mjs'
import { contractFactory } from '../../../fjs/ir/host/js/module.mjs'
import { loadProgram } from '../../../fjs/ir/l0/host/load.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../..')
const fixtures = join(here, 'runtime-dot-reuse')

/** @template {readonly ["ok", unknown] | readonly ["error", unknown]} T @param {string} stage @param {T} result @returns {Extract<T, readonly ["ok", unknown]>[1]} */
const take = (stage, result) => {
    const [status, value] = result
    if (status === 'error') {
        throw Object.assign(new Error(`${stage}: ${typeof value === 'string' ? value : JSON.stringify(value)}`), { stage, value })
    }
    return /** @type {Extract<T, readonly ["ok", unknown]>[1]} */ (value)
}
/** @param {unknown} v */
const show = v => {
    if (typeof v === 'function') { return { function: true } }
    if (v === undefined) { return { undefined: true } }
    try { return JSON.parse(JSON.stringify(v, (_, x) => x === undefined ? { undefined: true } : x)) }
    catch { return String(v) }
}
/** @param {unknown} e */
const thrown = e => {
    if (e !== null && typeof e === 'object' && 'stage' in e && 'message' in e) {
        return { refuse: String(e.stage), message: String(e.message) }
    }
    return { throw: show(e instanceof Error ? e.message : e) }
}

const runtimeGraph = /** @type {Exp} */ (runtimeEdag)
const runtimeRead = read(vm({ frame: [], args: [] })(runtimeGraph), 'runtime')
if (runtimeRead[0] !== 'ok' || runtimeRead[1] === null || typeof runtimeRead[1] !== 'object' || runtimeRead[1] instanceof Array) {
    throw new Error('package runtime has no runtime object')
}
const interpRuntime = /** @type {HostObject} */ (runtimeRead[1])
const errorSrc = take('error source', sourceOf(readFileSync(join(root, 'fjs/wasm/runtime/l1/error/module.f.js'), 'utf8')))
const errors = take('errors', errorTable(errorSrc.fast))
const l1src = take('l1 source', readL1())
const base = l1Runtime(errors)
const l1plain = take('L1', lower(l1Whole, base)(l1src.fast, l1src.imports))

/** @param {string} file @returns {Promise<Block>} */
const fastOf = async file => take('FAST', toFast(take('resolve', await runNodeEffect(resolve(file)))))

/**
 * @param {Block} fast
 * @param {boolean} [debug]
 */
const compileFast = (fast, debug = false) => {
    const runtime = { ...base, l1: l1plain, ...(debug ? { debug: true } : {}) }
    const lowered = take('lower', lowerMade({}, runtime)(fast))
    const made = staged(chainOf(wasmChecked))(lowered.module)
    const bytes = Uint8Array.from(write(emit(made[0] === 'error' ? take(made[1][0], /** @type {const} */ (['error', made[1][1]])) : made[1])))
    const compiled = new WebAssembly.Module(bytes)
    return loadProgram(contractFactory())(compiled)
}

/** @param {string} file @returns {Promise<Value>} */
const interpret = async file => {
    const graph = take('resolve', await runNodeEffect(resolve(file)))
    const analyzed = take('analysis', analysis(graph))
    const moduleValue = take('memo', memo(analyzed)({ args: [], runtime: interpRuntime }))
    const main = take('main', read(/** @type {ValueResult} */ (['ok', moduleValue]), 'main', interpRuntime, invokeWith(interpRuntime)))
    return main
}

/**
 * @param {Value} main
 * @param {unknown} input
 */
const callInterp = (main, input) => {
    const r = call(main, /** @type {Values} */ ([input]), invokeWith(interpRuntime))
    if (r[0] === 'ok') { return { ok: true, value: show(r[1]) } }
    const data = toData(r[1])
    return { ok: false, throw: data[0] === 'ok' ? show(data[1]) : String(r[1]) }
}

/**
 * @param {WebAssembly.Exports} api
 * @param {ContractHost} host
 * @param {unknown} input
 */
const wasmCall = (api, host, input) => {
    const owned = host.own(input)
    try {
        const main = api.main
        if (typeof main !== 'function') { throw new Error('WASM module has no main') }
        const answer = main(owned)
        if (typeof answer !== 'bigint') { throw new Error('main did not answer a handle') }
        const value = host.take(answer)
        host.drop(answer)
        host.drop(owned)
        return { ok: true, value: show(value) }
    } catch (e) {
        /** @type {unknown} */
        let thrownValue
        const hasThrown = api['heap.has_thrown']
        const takeThrown = api['heap.take_thrown']
        if (typeof hasThrown === 'function' && hasThrown() && typeof takeThrown === 'function') {
            const h = takeThrown()
            if (typeof h === 'bigint') {
                thrownValue = host.take(h)
                host.drop(h)
            }
        }
        const recover = api['heap.recover_to']
        if (typeof recover === 'function') { recover(0) }
        try { host.drop(owned) } catch { /* recovered */ }
        return { ok: false, throw: thrownValue === undefined ? String(e instanceof Error ? e.message : e) : show(thrownValue) }
    }
}

/** @param {unknown} compiled */
const loaded = compiled => compiled !== null && typeof compiled === 'object' && 'exports' in compiled && 'host' in compiled

/** @type {readonly (readonly [string, readonly unknown[]])[]} */
const programs = [
    ['map.f.js', [[1, 2], 'ab', null]],
    ['concat.f.js', [[1, 2], 'a']],
    ['at.f.js', [[1, 2], 'ab', { a: 1 }, null]],
    ['filter.f.js', [[0, 1], 'ab', null]],
    ['opt-map.f.js', [[1, 2], null]],
    ['opt-concat.f.js', [[1, 2], 'a']],
    ['opt-at.f.js', [[1, 2]]],
    ['opt-filter.f.js', [[0, 1]]],
    ['own-map.f.js', [0]],
    ['own-undefined.f.js', [0]],
    ['own-undefined-opt.f.js', [0]],
    ['noncallable.f.js', [0]],
    ['noncallable-opt.f.js', [0]],
    ['recv-opt-map.f.js', [null, [1, 2]]],
    ['order-map.f.js', [[1], null]],
    ['skip-map.f.js', [[1], null]],
    ['skip-undefined.f.js', [0]],
    ['recv-opt-skip.f.js', [null, [1]]],
    ['concat-none.f.js', [[1, 2], 'a']],
    ['concat-undef.f.js', [[1, 2]]],
    ['map-missing.f.js', [[1, 2]]],
    ['at-undef.f.js', [[1, 2]]],
    ['at-missing.f.js', [[1, 2]]],
    ['filter-missing.f.js', [[0, 1]]],
    ['concat-wrap.f.js', [[1, 2], []]],
    ['map-wrap.f.js', [[1, 2], []]],
    ['dot-wrap.f.js', [[1]]],
    ['member-map.f.js', [[1, 2]]],
    ['charcode.f.js', ['a']],
    ['slice.f.js', ['ab']],
]

const only = process.argv[2]
const selected = only === undefined ? programs : programs.filter(([name]) => name === only)
if (selected.length === 0) {
    throw new Error(`unknown witness ${only}; one of ${programs.map(([name]) => name).join(', ')}`)
}

const names = readdirSync(fixtures).filter(n => n.endsWith('.f.js')).sort()
let debugMismatches = 0
for (const [name, inputs] of selected) {
    const file = join(fixtures, name)
    /** @type {Value | undefined} */
    let main
    try { main = await interpret(file) }
    catch (e) {
        console.log(JSON.stringify({ name, interpret: thrown(e) }))
        continue
    }
    /** @type {number | undefined} */
    let fastCount
    /** @type {unknown} */
    let release
    /** @type {unknown} */
    let debug
    try {
        const fast = await fastOf(file)
        fastCount = fast.statements.length
        try { release = compileFast(fast) }
        catch (e) { release = thrown(e) }
        try { debug = compileFast(fast, true) }
        catch (e) { debug = thrown(e) }
    } catch (e) {
        release = thrown(e)
        debug = release
    }
    for (const input of inputs) {
        const interp = typeof main === 'function' ? callInterp(main, input) : { main: show(main) }
        const wasm = loaded(release)
            ? wasmCall(/** @type {{ exports: WebAssembly.Exports, host: ContractHost }} */ (release).exports, /** @type {{ exports: WebAssembly.Exports, host: ContractHost }} */ (release).host, input)
            : release
        const debugAnswer = loaded(debug)
            ? wasmCall(/** @type {{ exports: WebAssembly.Exports, host: ContractHost }} */ (debug).exports, /** @type {{ exports: WebAssembly.Exports, host: ContractHost }} */ (debug).host, input)
            : debug
        if (JSON.stringify(wasm) !== JSON.stringify(debugAnswer)) { debugMismatches += 1 }
        console.log(JSON.stringify({
            name,
            input: show(input),
            interp,
            wasm,
            debug: debugAnswer,
            ...(fastCount === undefined ? {} : { fastCount }),
        }))
    }
}
console.log(JSON.stringify({ done: true, files: names.length, selected: selected.length, debugMismatches }))
if (debugMismatches !== 0) { process.exitCode = 1 }
