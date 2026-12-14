/**
 * Browser/Node host for IR-emitted WASM: instantiate on a JavaScript host
 * and a timed call of a named export that answers a string (or other value
 * read through the host). The program's runtime is in the IR, so it needs
 * no NaNVM L0 (no-Rust 7e): [the loader](../../../ir/l0/host/load.mjs) reads
 * its layout and makes the [counting host](../../../ir/l0/host/count/module.mjs),
 * which packs short strings as NaNVM did (emit B). Used by the emit script
 * and by `effects/browser`'s `instantiateIr`.
 *
 * @module
 */

import { emitB, programHost } from '../../../ir/l0/host/count/module.mjs'
import { loadProgram } from '../../../ir/l0/host/load.mjs'
import { layoutOf } from '../../../ir/wasm/layout.mjs'

export { layoutOf }

/**
 * Loads a module on a fresh JavaScript host.
 *
 * @type {(compiled: WebAssembly.Module) => { readonly exports: WebAssembly.Exports, readonly host: import('../../../ir/l0/host/types.ts').Counting }}
 */
const loadJs = loadProgram((values, { data, scratch, entries }) => programHost(values, data, entries, emitB, scratch))

/**
 * A ready IR program: the compiled program module and the export to
 * invoke. `invoke` makes a fresh host and instance, then times only the
 * export call (plus host read/drop), matching the Rust→WASM path where
 * sample load sits outside the timed `run_sample`.
 *
 * @type {(program: WebAssembly.Module, exportName: string) => {
 *   readonly invoke: () => {
 *     readonly value: unknown,
 *     readonly memory: number,
 *     readonly growth: number,
 *     readonly time: number,
 *   },
 * }}
 */
export const bindIr = (program, exportName) => ({
    invoke: () => {
        const { exports, host: h } = loadJs(program)
        const f = exports[exportName]
        if (typeof f !== 'function') {
            throw new Error(`the IR module does not export ${exportName}`)
        }
        const memory = h.imports.memory
        const before = memory.buffer.byteLength
        const started = performance.now()
        const handle = f()
        const value = h.read(handle)
        h.imports.drop(handle)
        const time = performance.now() - started
        const after = memory.buffer.byteLength
        return { value, memory: after, growth: after - before, time }
    },
})

/**
 * Compiles program bytes into a bound IR runner, measuring startup
 * (compile only — not host instantiation).
 *
 * @type {(programBytes: ArrayBuffer, exportName: string) => {
 *   readonly invoke: () => {
 *     readonly value: unknown,
 *     readonly memory: number,
 *     readonly growth: number,
 *     readonly time: number,
 *   },
 *   readonly startup: number,
 * }}
 */
export const compileIr = (programBytes, exportName) => {
    const before = performance.now()
    const program = new WebAssembly.Module(programBytes)
    const bound = bindIr(program, exportName)
    const after = performance.now()
    return { ...bound, startup: after - before }
}
