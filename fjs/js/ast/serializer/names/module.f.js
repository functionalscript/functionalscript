/**
 * Symbolic binding names resolved to one counter at the output boundary.
 * Renderers identify bindings by scope and slot, mark declarations explicitly,
 * and reuse the same symbol at every reference. Allocation follows declaration
 * order across the complete document, including nested scopes. External frame
 * slots precede declarations, including unused slots.
 *
 * NUL delimits internal symbols. JavaScript literals escape NUL, so serialized
 * user data cannot introduce a symbol. This is a document representation, not
 * a parser or a rewrite of JavaScript identifiers.
 *
 * A chunk may be a marked run, `[text, kind]` (`fjs/text/marked`): a symbol
 * inside one is resolved in its text, and the run keeps its kind.
 *
 * A function's fixed parameter is named here once, by the function's
 * rendering scope, {@link _arg}, so that every writer reads a parameter by
 * the name its list declares.
 *
 * @module
 *
 * @import { Chunk } from '../../../../text/marked/types.ts'
 */

import { assertNotNullish } from '../../../../asserts/module.f.js'
import { chunkText } from '../../../../text/marked/module.f.js'
import { generate } from '../../../../types/array/generate/module.f.js'
import { fromEntries, mapGet } from '../../../../types/map/module.f.js'
import { fromValues, has, size, values } from '../../../../types/set/module.f.js'

/** A reference to a binding identified by its rendering scope and slot. @type {(key: string) => string} */
export const _name = key => `\u0000${key}\u0000`

/** Mark the declaration of a symbolic reference. @type {(reference: string) => string} */
export const _binding = reference => _name(`!${reference.slice(1, -1)}`)

/** A reference to fixed parameter `k` of the function at `path`. @type {(path: string, k: number) => string} */
export const _arg = (path, k) => _name(`${path}/arg${k}`)

/** Symbolic declarations in a text split at its NUL delimiters, in source order. @type {(parts: readonly string[]) => readonly string[]} */
const declared = parts => parts.filter((part, i) => i % 2 === 1 && part.startsWith('!')).map(part => part.slice(1))

/** Assign all names before replacing any reference, including a forward reference.
 * @type {(declarations: readonly string[], reserved: readonly string[], external: readonly string[]) => (parts: readonly string[]) => string} */
const resolver = (declarations, reserved, external) => {
    const reservedNames = fromValues(reserved)
    const keys = values(fromValues([
        ...external.map(reference => reference.slice(1, -1)),
        ...declarations,
    ]))
    // At most size(reservedNames) candidates can be occupied. Generate enough
    // numbers once, without recursion or copying an accumulated prefix.
    const available = generate(keys.length + size(reservedNames), n => n)
        .filter(n => !has(`$${n}`)(reservedNames))
    const numbers = fromEntries(keys.map((key, i) => /** @type {const} */ ([key, available[Number(i)]])))
    return parts => parts.map((part, i) => {
        if (i % 2 === 0) { return part }
        const key = part.startsWith('!') ? part.slice(1) : part
        return `$${assertNotNullish(mapGet(numbers, key), ['undeclared serializer binding', key])}`
    }).join('')
}

/** Resolve the symbolic names of a whole document, splitting it only once.
 * @type {(text: string, reserved?: readonly string[], external?: readonly string[]) => string} */
export const _resolveText = (text, reserved = [], external = []) => {
    const parts = text.split('\u0000')
    return resolver(declared(parts), reserved, external)(parts)
}

/** Resolve a chunked document while retaining its boundaries and token kinds.
 * @type {(chunks: readonly Chunk[], reserved?: readonly string[], external?: readonly string[]) => readonly Chunk[]} */
export const _resolve = (chunks, reserved = [], external = []) => {
    const parts = chunks.map(chunk => chunkText(chunk).split('\u0000'))
    const resolve = resolver(parts.flatMap(declared), reserved, external)
    return chunks.map((chunk, i) => {
        const text = resolve(parts[Number(i)])
        if (typeof chunk === 'string') { return text }
        const kind = chunk[1]
        return kind === undefined ? [text] : [text, kind]
    })
}
