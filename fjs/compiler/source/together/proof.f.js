/**
 * @import { Dir, State } from '../../../effects/node/virtual/types.ts'
 * @import { AstImport } from '../../ast/types.ts'
 * @import { _Source } from '../types.ts'
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { partialRun } from '../../../effects/mock/module.f.js'
import { ioError, step } from '../../../effects/module.f.js'
import { nodeCommands } from '../../../effects/node/module.f.js'
import { emptyState, virtualAt, virtualOperationMap } from '../../../effects/node/virtual/module.f.js'
import { utf8 } from '../../../text/module.f.js'
import { u8ListToVecMsb } from '../../../types/bit_vec/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { error } from '../../../types/result/module.f.js'
import { _gather, _rootSources } from './module.f.js'

/** A text that names its imports, one for each word; `!` is refused. @type {(source: _Source, text: string) => { readonly imports: readonly AstImport[], readonly text: string } | null} */
const words = (_, text) => text === '!' ? null : {
    imports: text.split(' ').filter(word => word !== '').map(specifier => ({ specifier, json: specifier.endsWith('.json'), name: null })),
    text,
}

/** What the programs at `paths` reach. @type {(paths: readonly string[]) => ReturnType<ReturnType<typeof _gather<NonNullable<ReturnType<typeof words>>>>>} */
const reached = paths => step(_rootSources(paths), _gather(words))

/** @type {Dir} */
const root = {
    'a.f.js': [utf8('./b.f.js ./d.json')],
    'b.f.js': [utf8('./a.f.js ./c.f.js')],
    'c.f.js': [utf8('')],
    'd.json': [utf8('1')],
    'refused.f.js': [utf8('!')],
    'missing.f.js': [utf8('./none.f.js ./refused.f.js')],
    'bare.f.js': [utf8('package')],
    'bytes.f.js': [u8ListToVecMsb([0xFF])],
}

/** The names of what `paths` reach: the modules with their imports, then the documents. @type {(paths: readonly string[]) => string} */
const names = paths => {
    const { modules, documents } = assertOk(virtualAt(root)(reached(paths))[1])
    const lines = toArray(modules).map(({ source, imports }) => `${source.path}:${imports.map(({ path }) => path).join()}`)
    return [...lines.toSorted(), ...toArray(documents).map(({ path }) => path)].join(' ')
}

export const proof = {
    // each once, over a cycle; the documents are noted and not parsed
    each: () => assertEq(names(['a.f.js', 'b.f.js', 'a.f.js']), 'a.f.js:b.f.js,d.json b.f.js:a.f.js,c.f.js c.f.js: d.json'),
    // what is refused is left out, and not what imports it
    refused: () => assertEq(names(['missing.f.js', 'bare.f.js', 'bytes.f.js']), 'missing.f.js:none.f.js,refused.f.js'),
    none: () => assertEq(names([]), ''),
    unresolved: () => {
        const run = partialRun(nodeCommands)({ ...virtualOperationMap, resolveFileModule: () => (/** @type {State} */ state) => [state, error(ioError({ message: 'no file' }))] })
        assertEq(assertOk(run({ ...emptyState, root })(_rootSources(['a.f.js']))[1]).length, 0)
    },
}
