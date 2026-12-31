/**
 * The boundaries between the aspects of `fjs/ir`
 * ([aspects.md](../../../doc/sasha-gil/ir/aspects.md)): which aspect each
 * folder belongs to, which aspects an aspect may import, and the imports
 * that cross a boundary all the same. The imports are the ones that the
 * compiler's own front end reads from a module, never a search of its
 * text. {@link sources} reads them from the tree, an effect, and
 * {@link crossings} is the rule over what it read.
 *
 * @module
 *
 * @import { Effect, NotImplemented } from '../../effects/types.ts'
 * @import { All, Readdir, ReadWhole } from '../../effects/node/types.ts'
 * @import { Aspect, Source } from './types.ts'
 */

import { assertNotNullish } from '../../asserts/module.f.js'
import { _parseModule } from '../../compiler/source/module.f.js'
import { allFiles } from '../../dev/module.f.js'
import { catchStep, mapStep, pureError, step } from '../../effects/module.f.js'
import { allOk, errorMessage } from '../../effects/node/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { at, fromEntries } from '../../types/ordered_map/module.f.js'

/**
 * The aspect of each area of `fjs/ir`. An area is a folder next to this
 * one, or `.` for the modules of `fjs/ir` itself; a folder inside
 * `pipeline` that the emitters read is an area of its own, and so is the
 * C emitter's `host`, which is FunctionalScript's host in C and no part
 * of the emitter.
 *
 * @type {readonly (readonly [string, Aspect])[]}
 */
const areas = [
    ['.', 'language'], ['print', 'language'], ['names', 'language'], ['view', 'language'], ['split', 'language'],
    ['check', 'disciplines'],
    ['lifetime', 'passes'], ['inline', 'passes'], ['records', 'passes'], ['assume', 'passes'],
    ['pipeline/literals', 'prepared'], ['pipeline/codes', 'prepared'], ['pipeline/rounds', 'prepared'],
    ['wasm', 'emitters'], ['c', 'emitters'],
    ['c/host', 'runtime'],
    ['pipeline', 'pipeline'],
    ['l0', 'runtime'], ['runtime', 'runtime'], ['native', 'runtime'], ['host', 'runtime'],
    ['from_fast', 'source'],
    ['build', 'driver'], ['boundaries', 'driver'],
]

const aspects = fromEntries(areas)

/**
 * The areas that stand apart: experiments, measurements and the guide,
 * which nothing of the aspects imports and which the boundaries do not
 * judge.
 *
 * @type {readonly string[]}
 */
export const apart = ['benchmark', 'bridge-b1', 'encoded-v2', 'guide', 'ownership-b1', 'packed-v1', 'providers-v3']

/**
 * What each aspect may import besides itself. The language imports no
 * other; a discipline, a pass and a runtime are written in the language;
 * an emitter reads the language and what the pipeline prepared for it;
 * the source language, FunctionalScript's lowering, composes all but the
 * emitters; the driver runs everything.
 *
 * @type {readonly (readonly [Aspect, readonly Aspect[]])[]}
 */
const allowed = [
    ['language', []],
    ['disciplines', ['language']],
    ['passes', ['language', 'disciplines']],
    ['prepared', ['language', 'disciplines']],
    ['emitters', ['language', 'prepared']],
    ['pipeline', ['language', 'disciplines', 'passes', 'prepared', 'emitters']],
    ['runtime', ['language']],
    ['source', ['language', 'disciplines', 'passes', 'prepared', 'pipeline', 'runtime']],
    ['driver', ['language', 'disciplines', 'passes', 'prepared', 'emitters', 'pipeline', 'runtime', 'source']],
]

const may = fromEntries(allowed)

/**
 * The area of a module by its path under `fjs/ir`: its first folder, or
 * its first two where the two are an area of their own, or `.`.
 *
 * @type {(path: string) => string}
 */
export const areaOf = path => {
    const parts = path.split('/')
    if (parts.length === 1) { return '.' }
    const two = `${parts[0]}/${parts[1]}`
    return parts.length > 2 && at(two)(aspects) !== null ? two : parts[0]
}

/**
 * The path under `fjs/ir` that a module at `path` names by a relative
 * `specifier`, or `null` where the specifier leaves `fjs/ir`.
 *
 * @type {(path: string, specifier: string) => string | null}
 */
export const resolve = (path, specifier) => {
    const here = path.split('/').slice(0, -1)
    const to = specifier.split('/').reduce(/** @type {(at: readonly string[] | null, part: string) => readonly string[] | null} */ ((at, part) =>
        at === null || part === '.' ? at
        : part !== '..' ? [...at, part]
        : at.length === 0 ? null
        : at.slice(0, -1)), /** @type {readonly string[] | null} */ (here))
    return to === null ? null : to.join('/')
}

/**
 * The imports that cross a boundary, one line for each imported name, in
 * the order of the modules and of their imports: an import of an aspect
 * that the module's own may not import, an import of an area that has no
 * aspect, and a module in an area that has none and is not {@link apart}.
 *
 * @type {(sources: readonly Source[]) => readonly string[]}
 */
export const crossings = sources => sources.flatMap(([path, imports]) => {
    const area = areaOf(path)
    const from = at(area)(aspects)
    if (from === null) { return apart.includes(area) ? [] : [`${path}: ${area} is an area of no aspect`] }
    const others = assertNotNullish(at(from)(may))
    return imports.flatMap(([specifier, name]) => {
        const target = resolve(path, specifier)
        if (target === null) { return [] }
        const to = at(areaOf(target))(aspects)
        return to === from || (to !== null && others.includes(to)) ? []
            : [`${path}: ${name} from ${target}, ${from} from ${to ?? `${areaOf(target)}, an area of no aspect`}`]
    })
})

/**
 * The crossings that are left, each with the step that takes it away.
 *
 * - The checker's reference interfaces of `l0` go when its callers give
 *   them (step 5 of the note).
 * - Its address-free pack rule, `check/pack`, reads the runtime's box and
 *   strings until declared shapes replace it
 *   ([declared-shapes.md](../../../doc/sasha-gil/ir/declared-shapes.md), step 3).
 * - The records pass names the runtime's `any` until it takes the dynamic
 *   type as a parameter (step 4 of the note).
 * - The C host tells a reference map by the code of the helper that makes
 *   it, which the lowering names.
 *
 * @type {readonly string[]}
 */
export const known = [
    'c/host/embedded/module.f.js: helperCodeOf from from_fast/bound/module.f.js, runtime from source',
    'check/module.f.js: hostRename from l0/module.f.js, disciplines from runtime',
    'check/module.f.js: memory from l0/module.f.js, disciplines from runtime',
    'check/module.f.js: ref from l0/module.f.js, disciplines from runtime',
    'check/pack/module.f.js: SHORT_BIGINT from runtime/box/module.f.js, disciplines from runtime',
    'check/pack/module.f.js: SHORT_MOST from runtime/box/module.f.js, disciplines from runtime',
    'check/pack/module.f.js: fields from runtime/string/ir.f.js, disciplines from runtime',
    'check/pack/module.f.js: patterns from runtime/string/short.f.js, disciplines from runtime',
    'records/module.f.js: any from l0/module.f.js, passes from runtime',
]

/** Whether a file is a module that the boundaries judge: authored FunctionalScript that is no proof and no test library. @type {(path: string) => boolean} */
const isModule = path => path.endsWith('.f.js') && !path.endsWith('proof.f.js') && !path.endsWith('testlib.f.js')

/**
 * The modules under `root`, the path of `fjs/ir`, each with its imports as
 * the compiler's front end reads them, sorted by their paths, or why a
 * file was not read: a reason in words, or the command that the host
 * does not have.
 *
 * @type {(root: string) => Effect<Readdir | All | ReadWhole, readonly Source[], string | NotImplemented>}
 */
export const sources = root => step(
    catchStep(allFiles(root, isModule), e => pureError(errorMessage(e))),
    paths => allOk(...paths.toSorted().map(path => mapStep(
        catchStep(_parseModule(path), e => pureError(`${path}: ${e.message}`)),
        ({ imports }) => /** @type {Source} */ ([path.slice(root.length + 1), imports.map(i => /** @type {const} */ ([i.specifier, assertNotNullish(entry(i, 'name'))]))])))))
