/**
 * Programs linked as [`resolve`](../module.f.js) links one, their files parsed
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
 * `resolveOver` then takes each program over the modules made, so what is
 * left is read again in the walk's order, and the refusal is the walk's.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../../../effects/types.ts'
 * @import { Parallel, ReadWhole, ResolveFileModule } from '../../../effects/node/types.ts'
 * @import { Exp } from '../../../edag/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { ParseError, ResolvedModule } from '../../parser/types.ts'
 * @import { _ImportSource, _Source } from '../../source/types.ts'
 * @import { _Linked, _Resolved, _Selected } from '../types.ts'
 * @import { RefMap } from '../../../types/ref_map/types.ts'
 * @import { _Parsed, _Waiting } from './types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { catchStep, foldStep, mapStep, pureError, pureOk, step } from '../../../effects/module.f.js'
import { errorMessage } from '../../../effects/node/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { empty, lookup, replace } from '../../../types/ordered_map/module.f.js'
import { empty as noClosures } from '../../../types/ref_map/module.f.js'
import { _attributeError, _fileError, _parseJson, _rootSource, parse } from '../../source/module.f.js'
import { _bySize, _each, _gather, _orNull, _rootSources } from '../../source/together/module.f.js'
import { _evaluated, _linkedModule, _linking, _withSelected, resolveOver } from '../module.f.js'

/** A module's text parsed, or `null` where it does not parse. @type {(source: _Source, text: string) => ResolvedModule | null} */
const parsed = ({ path }, text) => {
    const [tag, value] = parse(path)(text)
    return tag === 'error' ? null : value
}

/** A JSON document complete; `null` is a document too, which the walk reads again. @type {(source: _Source) => (complete: _Linked) => Effect<ReadWhole, _Linked, never>} */
const readDocument = ({ id, path }) => complete => mapStep(_orNull(_parseJson(path)), value =>
    value === null ? complete : replace(id, _linking.json(value, null), complete))

/** Every module and document that sources reach, wave by wave. */
const gather = _gather(parsed)

/** What each import of a module selects, or `null` where one selects nothing. @type {(complete: _Linked, imports: readonly _ImportSource[]) => readonly _Selected[] | null} */
const selected = (complete, imports) => {
    const values = imports.map(source => {
        const module = _attributeError(source) === null ? lookup(source.id, complete) : null
        const value = module === null ? undefined : _linking.select(module, /** @type {string | null} */ (entry(source, 'name')))
        return module === null || value === undefined ? null : { module, value }
    })
    return values.some(x => x === null) ? null : /** @type {readonly _Selected[]} */ (values)
}

/** The modules that wait for the identity `id` no longer do; those that wait for none come to `ready`. @type {(state: { readonly waiting: _Waiting, readonly ready: List<_Parsed> }, id: string) => { readonly waiting: _Waiting, readonly ready: List<_Parsed> }} */
const release = (state, id) => toArray(lookup(id, state.waiting.users)).reduce(({ waiting, ready }, module) => {
    const name = module.source.id
    const left = assertNotNullish(lookup(name, waiting.left)) - 1
    return { waiting: { ...waiting, left: replace(name, left, waiting.left) }, ready: left === 0 ? { first: module, tail: ready } : ready }
}, state)

/**
 * The modules made of `ready` and, round by round, of those that wait. What
 * the values that a round imports establish is added to `closures` before
 * it, so its tasks find it and none walks a graph that it imports. The tasks
 * cannot answer it, since it holds reference maps, so it is computed here,
 * between the rounds, and only of a module that another waits for.
 *
 * @type {(ready: readonly _Parsed[], waiting: _Waiting, complete: _Linked, closures: RefMap) => Effect<Parallel, _Linked, IoChannel>}
 */
const link = (ready, waiting, complete, closures) => {
    const round = ready.toSorted(_bySize).flatMap(({ source, module, imports }) => {
        const values = selected(complete, imports)
        return values === null ? [] : [{ source, module, chosen: values }]
    })
    if (round.length === 0) { return pureOk(complete) }
    const known = round.reduce((map, { chosen }) => chosen.reduce(_withSelected, map), closures)
    /** @type {(item: typeof round[number]) => _Resolved | null} */
    const made = ({ source, module, chosen }) => {
        const [tag, value] = _linkedModule(source, chosen.map(({ value }) => value), module, known)
        return tag === 'error' ? null : value
    }
    return step(_each(made, round), modules => {
        const done = round.flatMap(({ source: { id } }, k) => {
            const module = modules[Number(k)]
            return module === null ? []
                : [/** @type {const} */ ([id, lookup(id, waiting.users) === null ? module : _evaluated(known, module)])]
        })
        const next = done.reduce((state, [id]) => release(state, id), { waiting, ready: /** @type {List<_Parsed>} */ (null) })
        return link(toArray(next.ready), next.waiting, done.reduce((map, [id, module]) => replace(id, module, map), complete), known)
    })
}

/** Every module that `modules` make over the documents in `complete`, each after its imports. @type {(modules: List<_Parsed>, complete: _Linked) => Effect<Parallel, _Linked, IoChannel>} */
const linkAll = (modules, complete) => {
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
    return link(all.flatMap(({ module, imports }) => imports.length === 0 ? [module] : []), waiting, complete, noClosures)
}

/** The modules that `roots` reach, each made where nothing is wrong with it or with what it imports. @type {(roots: readonly _Source[]) => Effect<ReadWhole | ResolveFileModule | Parallel, _Linked, IoChannel>} */
const linkedFrom = roots => step(gather(roots.filter(({ json }) => !json)), ({ modules, documents }) => {
    const complete = foldStep(pureOk(toArray(documents)), empty, readDocument)
    return step(complete, documents => linkAll(modules, documents))
})

/**
 * The modules that the programs at `paths` reach, each made once, for
 * `resolveOver` to take each of the programs over. A module that is refused,
 * and each that imports it, is not among them, and neither is a path that
 * names no file.
 *
 * @type {(paths: readonly string[]) => Effect<ReadWhole | ResolveFileModule | Parallel, _Linked, IoChannel>}
 */
export const linkTogether = paths => step(_rootSources(paths), linkedFrom)

/**
 * The program at `path` as one EDAG, as `resolve` answers it, with its
 * refusals.
 *
 * @type {(path: string) => Effect<ReadWhole | ResolveFileModule | Parallel, Exp, ParseError>}
 */
export const resolveTogether = path => {
    const linked = step(_rootSource(path), root =>
        catchStep(linkedFrom([root]), e => pureError(_fileError(path)(errorMessage(e)))))
    const resolved = step(linked, complete => resolveOver(path, complete))
    return mapStep(resolved, ([, program]) => program)
}
