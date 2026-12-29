/**
 * The modules that programs reach, read wave by wave and the texts of each
 * wave parsed at the same time where the host can: first the files given,
 * then those that they import and no wave has met. The larger files come
 * first in a wave, so that no long one starts last.
 *
 * It decides no refusal. A file that is not there or does not parse, and an
 * import that a rule refuses, leave their module out, and the caller's own
 * walk, which reads what it does not find here, says why.
 *
 * @module
 *
 * @import { Effect, IoChannel, Operation } from '../../../effects/types.ts'
 * @import { Parallel, ReadWhole, ResolveFileModule } from '../../../effects/node/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { _ImportSource, _Source } from '../types.ts'
 * @import { _File, _Importing, _Located, _Met, _Reading } from './types.ts'
 */

import { catchStep, foldStep, mapStep, pureOk, step } from '../../../effects/module.f.js'
import { parallel, readWhole, wholeBytes } from '../../../effects/node/module.f.js'
import { fromU8List } from '../../../text/utf8/module.f.js'
import { length } from '../../../types/bit_vec/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { empty as noIds, holds, including } from '../../../types/string_set/module.f.js'
import { _attributeError, _importSources, _rootSource } from '../module.f.js'

/** `e`'s answer, or `null` where it fails: the caller's walk says why. @type {<O extends Operation, T>(e: Effect<O, T, unknown>) => Effect<O, T | null, never>} */
export const _orNull = e => catchStep(e, () => pureOk(null))

/** Larger first. @type {(a: { readonly size: number }, b: { readonly size: number }) => number} */
export const _bySize = (a, b) => b.size - a.size

/** `f` of each item, at the same time where the host can. @type {<A, B>(f: (item: A) => B, items: readonly A[]) => Effect<Parallel, readonly B[], IoChannel>} */
export const _each = (f, items) => parallel(k => f(items[Number(k)]), items.length)

/** The source at `path` in front of `tail`, or `tail` where the host does not resolve it. @type {(path: string) => (tail: List<_Source>) => Effect<ResolveFileModule, List<_Source>, never>} */
const rootOf = path => tail => mapStep(_orNull(_rootSource(path)), first => first === null ? tail : { first, tail })

/** The sources at `paths`, without those that the host does not resolve. @type {(paths: readonly string[]) => Effect<ResolveFileModule, readonly _Source[], never>} */
export const _rootSources = paths => mapStep(foldStep(pureOk(paths), null, rootOf), toArray)

/** A module's file that no wave has met, read; a JSON document is only noted. @type {<M>(source: _Source) => (state: _Reading<M>) => Effect<ReadWhole, _Reading<M>, never>} */
const readOne = source => ({ met, files }) => {
    const { id, path, json } = source
    if (holds(id, met.seen) || _attributeError(source) !== null) { return pureOk({ met, files }) }
    const seen = { ...met, seen: including(id, met.seen) }
    if (json) { return pureOk({ met: { ...seen, documents: { first: source, tail: met.documents } }, files }) }
    return mapStep(_orNull(readWhole(path)), chunks => ({
        met: seen,
        files: chunks === null ? files : { first: { source, chunks, size: chunks.reduce((n, v) => n + Number(length(v)), 0) }, tail: files },
    }))
}

/** A module's imports located, or the module left where one cannot be. @type {<M extends _Importing>(entry: readonly [_File, M | null]) => (state: _Located<M>) => Effect<ResolveFileModule, _Located<M>, never>} */
const locate = ([{ source, size }, module]) => state => module === null ? pureOk(state)
    : mapStep(_orNull(_importSources(source)(module.imports)), imports => imports === null ? state : {
        modules: { first: { source, size, module, imports }, tail: state.modules },
        next: imports.reduce((/** @type {List<_ImportSource>} */ tail, first) => ({ first, tail }), state.next),
    })

/**
 * Every module and document that `sources` reach. `parse` makes a module of
 * a text, or `null` where the text is none; what it makes crosses from the
 * process that parses, so it holds no more than the caller needs.
 *
 * @template {_Importing} M
 * @param {(source: _Source, text: string) => M | null} parse
 * @returns {(sources: readonly _Source[]) => Effect<ReadWhole | ResolveFileModule | Parallel, _Met<M>, IoChannel>}
 */
export const _gather = parse => {
    /** @type {(file: _File) => M | null} */
    const parsed = ({ source, chunks }) => {
        const text = fromU8List(wholeBytes(chunks))
        return text === null ? null : parse(source, text)
    }
    /** @type {(source: _Source) => (state: _Reading<M>) => Effect<ReadWhole, _Reading<M>, never>} */
    const readNew = readOne
    /** @type {(entry: readonly [_File, M | null]) => (state: _Located<M>) => Effect<ResolveFileModule, _Located<M>, never>} */
    const locateOne = locate
    /** @type {(sources: readonly _Source[], met: _Met<M>) => Effect<ReadWhole | ResolveFileModule | Parallel, _Met<M>, IoChannel>} */
    const waves = (sources, met) => {
        if (sources.length === 0) { return pureOk(met) }
        /** @type {_Reading<M>} */
        const none = { met, files: null }
        const read = foldStep(pureOk(sources), none, readNew)
        return step(read, ({ met, files }) => {
            const wave = toArray(files).toSorted(_bySize)
            return step(_each(parsed, wave), modules => {
                const located = foldStep(
                    pureOk(wave.map((file, k) => /** @type {const} */ ([file, modules[Number(k)]]))),
                    { modules: met.modules, next: null },
                    locateOne)
                return step(located, ({ modules, next }) => waves(toArray(next), { ...met, modules }))
            })
        })
    }
    return sources => waves(sources, { seen: noIds, modules: null, documents: null })
}
