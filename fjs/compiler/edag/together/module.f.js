/**
 * A program linked as [`resolve`](../module.f.js) links it, its files parsed
 * and lowered at the same time where the host can.
 *
 * What depends on nothing of each other goes to one `parallel`: the text of
 * the files that the files before them import first, wave by wave; then the
 * lowering of the modules whose imports are all complete, round by round.
 * The larger files come first in each, so that no long one starts last.
 *
 * It decides no refusal. A module is made here only where nothing is wrong
 * with it or with what it imports: a file that is not there or does not
 * parse, an import that a rule refuses, a cycle and a missing export leave
 * their module, and each that imports it, not made. The walk of
 * `resolveOver` then takes the program over the modules made, so what is
 * left is read again in the walk's order, and the refusal is the walk's.
 *
 * @module
 *
 * @import { Effect } from '../../../effects/types.ts'
 * @import { Parallel, ReadWhole, ResolveFileModule } from '../../../effects/node/types.ts'
 * @import { Exp } from '../../../edag/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { ParseError, ResolvedModule } from '../../parser/types.ts'
 * @import { _ImportSource, _Source } from '../../source/types.ts'
 * @import { _Linked, _Resolved } from '../types.ts'
 * @import { _File, _Located, _Met, _Parsed, _Reading, _Waiting } from './types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { catchStep, foldStep, mapStep, pureError, pureOk, step } from '../../../effects/module.f.js'
import { errorMessage, parallel, readWhole, wholeBytes } from '../../../effects/node/module.f.js'
import { fromU8List } from '../../../text/utf8/module.f.js'
import { length } from '../../../types/bit_vec/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { empty, lookup, replace } from '../../../types/ordered_map/module.f.js'
import { empty as noIds, holds, including } from '../../../types/string_set/module.f.js'
import { _attributeError, _fileError, _importSources, _parseJson, _rootSource, parse } from '../../source/module.f.js'
import { _linking, resolveOver } from '../module.f.js'

/** `e`'s answer, or `null` where it fails: the walk says why. @type {<O extends import('../../../effects/types.ts').Operation, T>(e: Effect<O, T, unknown>) => Effect<O, T | null, never>} */
const orNull = e => catchStep(e, () => pureOk(null))

/** Larger first. @type {(a: { readonly size: number }, b: { readonly size: number }) => number} */
const bySize = (a, b) => b.size - a.size

/** `f` of each item, at the same time where the host can. @type {<A, B>(f: (item: A) => B, items: readonly A[], path: string) => Effect<Parallel, readonly B[], ParseError>} */
const each = (f, items, path) => catchStep(
    parallel(k => f(items[Number(k)]), items.length),
    e => pureError(_fileError(path)(errorMessage(e))))

/** A file's module, or `null` where its text is none. @type {(file: _File) => ResolvedModule | null} */
const parsed = ({ source: { path }, chunks }) => {
    const text = fromU8List(wholeBytes(chunks))
    if (text === null) { return null }
    const [tag, value] = parse(path)(text)
    return tag === 'error' ? null : value
}

// ── the files ─────────────────────────────────────────────────────────────────

/** A file that no wave has met, read; a JSON document is complete at once. @type {(source: _Source) => (state: _Reading) => Effect<ReadWhole, _Reading, never>} */
const readOne = source => ({ met, files }) => {
    const { id, path, json } = source
    if (holds(id, met.seen) || _attributeError(source) !== null) { return pureOk({ met, files }) }
    const seen = { ...met, seen: including(id, met.seen) }
    if (json) {
        return mapStep(orNull(_parseJson(path)), value => ({
            // `null` is a document too: the walk reads that one again
            met: value === null ? seen : { ...seen, complete: replace(id, _linking.json(value, null), seen.complete) },
            files,
        }))
    }
    return mapStep(orNull(readWhole(path)), chunks => ({
        met: seen,
        files: chunks === null ? files : { first: { source, chunks, size: chunks.reduce((n, v) => n + Number(length(v)), 0) }, tail: files },
    }))
}

/** A module's imports located, or the module left where one cannot be. @type {(entry: readonly [_File, ResolvedModule | null]) => (state: _Located) => Effect<ResolveFileModule, _Located, never>} */
const locate = ([{ source, size }, module]) => state => module === null ? pureOk(state)
    : mapStep(orNull(_importSources(source)(module.imports)), imports => imports === null ? state : {
        modules: { first: { source, size, module, imports }, tail: state.modules },
        next: imports.reduce((/** @type {List<_ImportSource>} */ tail, first) => ({ first, tail }), state.next),
    })

/** Every file that `sources` reach, wave by wave. @type {(sources: readonly _Source[], met: _Met, path: string) => Effect<ReadWhole | ResolveFileModule | Parallel, _Met, ParseError>} */
const gather = (sources, met, path) => {
    if (sources.length === 0) { return pureOk(met) }
    const read = foldStep(pureOk(sources), { met, files: null }, readOne)
    return step(read, ({ met, files }) => {
        const wave = toArray(files).toSorted(bySize)
        return step(each(parsed, wave, path), modules => {
            const located = foldStep(
                pureOk(wave.map((file, k) => /** @type {const} */ ([file, modules[Number(k)]]))),
                { modules: met.modules, next: null },
                locate)
            return step(located, ({ modules, next }) => gather(toArray(next), { ...met, modules }, path))
        })
    })
}

// ── the modules ───────────────────────────────────────────────────────────────

/** What each import of a module selects, or `null` where one selects nothing. @type {(complete: _Linked, imports: readonly _ImportSource[]) => readonly Exp[] | null} */
const selected = (complete, imports) => {
    const values = imports.map(source => {
        const module = _attributeError(source) === null ? lookup(source.id, complete) : null
        return module === null ? undefined : _linking.select(module, /** @type {string | null} */ (entry(source, 'name')))
    })
    return values.some(x => x === undefined) ? null : /** @type {readonly Exp[]} */ (values)
}

/** The modules that wait for the identity `id` no longer do; those that wait for none come to `ready`. @type {(state: { readonly waiting: _Waiting, readonly ready: List<_Parsed> }, id: string) => { readonly waiting: _Waiting, readonly ready: List<_Parsed> }} */
const release = (state, id) => toArray(lookup(id, state.waiting.users)).reduce(({ waiting, ready }, module) => {
    const name = module.source.id
    const left = assertNotNullish(lookup(name, waiting.left)) - 1
    return { waiting: { ...waiting, left: replace(name, left, waiting.left) }, ready: left === 0 ? { first: module, tail: ready } : ready }
}, state)

/** The modules made of `ready` and, round by round, of those that wait. @type {(ready: readonly _Parsed[], waiting: _Waiting, complete: _Linked, path: string) => Effect<Parallel, _Linked, ParseError>} */
const link = (ready, waiting, complete, path) => {
    const round = ready.toSorted(bySize).flatMap(({ source, module, imports }) => {
        const values = selected(complete, imports)
        return values === null ? [] : [{ source, module, chosen: values }]
    })
    if (round.length === 0) { return pureOk(complete) }
    /** @type {(item: typeof round[number]) => _Resolved | null} */
    const made = ({ source, module, chosen }) => {
        const [tag, value] = _linking.module(source, chosen, module, null)
        return tag === 'error' ? null : value
    }
    return step(each(made, round, path), modules => {
        const done = round.flatMap(({ source: { id } }, k) => {
            const module = modules[Number(k)]
            return module === null ? [] : [/** @type {const} */ ([id, module])]
        })
        const next = done.reduce((state, [id]) => release(state, id), { waiting, ready: /** @type {List<_Parsed>} */ (null) })
        return link(toArray(next.ready), next.waiting, done.reduce((map, [id, module]) => replace(id, module, map), complete), path)
    })
}

/** Every module that the files met make, each after its imports. @type {(met: _Met, path: string) => Effect<Parallel, _Linked, ParseError>} */
const linkAll = ({ modules, complete }, path) => {
    const all = toArray(modules).map(module => {
        const imports = module.imports.filter(({ id }) => lookup(id, complete) === null)
        return { module, imports }
    })
    /** @type {_Waiting} */
    const none = { left: empty, users: empty }
    const waiting = all.reduce(({ left, users }, { module, imports }) => ({
        left: replace(module.source.id, imports.length, left),
        users: imports.reduce((map, { id }) => replace(id, { first: module, tail: lookup(id, map) }, map), users),
    }), none)
    return link(all.flatMap(({ module, imports }) => imports.length === 0 ? [module] : []), waiting, complete, path)
}

/**
 * The program at `path` as one EDAG, as `resolve` answers it, with its
 * refusals.
 *
 * @type {(path: string) => Effect<ReadWhole | ResolveFileModule | Parallel, Exp, ParseError>}
 */
export const resolveTogether = path => {
    const met = step(_rootSource(path), root => gather(root.json ? [] : [root], { seen: noIds, modules: null, complete: empty }, path))
    const linked = step(met, m => linkAll(m, path))
    return mapStep(step(linked, complete => resolveOver(path, complete)), ([, program]) => program)
}
