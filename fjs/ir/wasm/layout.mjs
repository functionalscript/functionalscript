/**
 * Reads a module's `fjs.layout` custom section: how many bytes of data
 * segments and how many table entries the host must make. Shared by the
 * emitter's host proofs and by the demo IR runner — not a test helper.
 * Only the engine's `customSections` lives here; [the codec](./layout/module.f.js)
 * reads the bytes.
 *
 * @module
 */

import { fromSections, name } from './layout/module.f.js'

/**
 * What a module's `fjs.layout` asks for: the bytes of its data segments,
 * the scratch space after them (for `Words.read_words` / `Words.scratch`),
 * and the entries of its table, `0` each where it has none. A malformed
 * section, or more than one, throws.
 *
 * @type {(m: WebAssembly.Module) => import('./layout/types.ts').Layout}
 */
export const layoutOf = m => {
    const [tag, value] = fromSections(WebAssembly.Module.customSections(m, name).map(s => [...new Uint8Array(s)]))
    if (tag === 'error') { throw new Error(value) }
    const [data, scratch, entries] = value
    return { data, scratch, entries }
}
