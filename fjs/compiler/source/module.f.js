/**
 * Shared source loading, parsing, import admission and the import walk for the
 * EDAG linker and represented module interpreter. What a module becomes —
 * lowering or initialization — belongs to their callers.
 *
 * @module
 * @import { Unknown as JsonUnknown } from '../../media/json/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { ParseError, ResolvedModule } from '../parser/types.ts'
 * @import { ModuleTokenWithMetadata } from '../tokenizer/types.ts'
 * @import { AstImport } from '../ast/types.ts'
 * @import { _Context, _ImportSource, _Load, _Source } from './types.ts'
 * @import { Operation, Effect } from '../../effects/types.ts'
 * @import { IoChannel, ReadWhole, ResolveFileModule } from '../../effects/node/types.ts'
 * @import { EdagValue, Object as ValueObject } from '../../edag/value/types.ts'
 * @import { List } from '../../types/list/types.ts'
 */

import { error } from '../../types/result/module.f.js'
import { assert, todo } from '../../asserts/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { fromValue } from '../../edag/module.f.js'
import { tokenize } from '../tokenizer/module.f.js'
import { codeUnits } from '../../text/utf16/module.f.js'
import { decode as decodeImportPath, specifierKind } from '../../path/import/module.f.js'
import { parseFromTokens } from '../parser/module.f.js'
import { explain, looseEquality } from '../explain/module.f.js'
import { parse as jsonParse } from '../../media/json/module.f.js'
import { catchStep, foldStep, history, historyStep, mapStep, pure, pureError, pureOk, step } from '../../effects/module.f.js'
import { errorMessage, isNotFound, readWholeBytes, resolveFileModule } from '../../effects/node/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { fromU8List } from '../../text/utf8/module.f.js'
import { contains, empty as noIds, remove, set as add } from '../../types/string_set/module.f.js'
import { setReplace, at } from '../../types/ordered_map/module.f.js'

/**
 * An error about a file rather than a token — not found, not UTF-8, a bad
 * import, a cycle: it names the file and has no position. Exported for both
 * linkers, which refuse files too; the `_` says linkage.
 *
 * @type {(path: string) => (message: string) => ParseError}
 */
export const _fileError = path => message => ({ message, metadata: null, path })

/**
 * Reports a read's failure as a `ParseError` naming the file. Both readers
 * want this and neither wants the node channel's vocabulary.
 *
 * Only a missing file is `file not found`; any other failure — a directory, a
 * permission, a runner without the operation — keeps the host's own words, so
 * the error does not send the reader looking for a file that is there.
 *
 * @type {(path: string) => <O extends Operation, T>(e: Effect<O, T, IoChannel>) => Effect<O, T, ParseError>}
 */
const readError = path => e =>
    catchStep(e, err => pureError(_fileError(path)(isNotFound(err) ? 'file not found' : errorMessage(err))))

/**
 * Reads a source — a module, a JSON import or a `.json` input — as UTF-8
 * text, refusing bytes that are not correct UTF-8 rather than decoding them:
 * a lenient decoder turns a raw `FF` in a string into U+00FF where a
 * JavaScript host reads U+FFFD, a different successful value (DESIGN.md §10).
 * `fromU8List` is the checked decoder, answering `null` for a malformed,
 * overlong or surrogate sequence. The check lives here, not in
 * `readUtf8File`, whose other callers take any failed read as absence.
 *
 * The bytes come from `readWholeBytes` rather than `readFile`, whose one `Vec`
 * caps a file at 128 KiB: a generated data module passes that easily.
 *
 * @type {(path: string) => Effect<ReadWhole, string, ParseError>}
 */
export const readSource = path => step(
    readError(path)(readWholeBytes(path)),
    bytes => {
        const text = fromU8List(bytes)
        return text === null
            ? pureError(_fileError(path)('not UTF-8 text'))
            : pureOk(text)
    })

/** A module's tokens, each placed in the file `path`. @type {(path: string, text: string) => List<ModuleTokenWithMetadata>} */
const tokensOf = (path, text) => tokenize(codeUnits(text))(path)

/**
 * The front end over a module's text: the tokenizer over its code units, then
 * the parser, the one composition every reader of a module goes through —
 * `transpile` behind the file system, and the subset-law proof over the
 * DataJS corpus directly — so that a proof of the front end exercises the
 * front end rather than a second assembly of its parts. `path` names the
 * text in the positions an error carries. A refusal is the parser's own;
 * {@link _parseModule} explains it.
 *
 * @type {(path: string) => (text: string) => Result<ResolvedModule, ParseError>}
 */
export const parse = path => text => parseFromTokens(tokensOf(path, text))

/**
 * `catchStep` rather than a branch on the read's `Result`: however the read
 * failed — missing file, unreadable, a runner without `readWhole` — the answer
 * a transpiler gives is a `ParseError`, so the node channel is
 * translated once here rather than travelling any further. Exported for the
 * EDAG linker in `../edag`, which reads a module the same way; the `_` says
 * that export is linkage rather than API.
 *
 * A refusal is explained by [`../explain`](../explain/module.f.js), over
 * tokens read again: a module that is accepted keeps none.
 *
 * @type {(path: string) => Effect<ReadWhole, ResolvedModule, ParseError>}
 */
export const _parseModule = path => step(readSource(path), text => {
    const parsed = parse(path)(text)
    return parsed[0] === 'ok'
        ? pureOk(parsed[1])
        : pureError(explain(text, toArray(tokensOf(path, text)))(parsed[1]))
})

/**
 * A module's refusal after it was parsed, placed where its `==` or `!=` is
 * when that is the reason. The file is read again only here, so an accepted
 * module costs nothing.
 *
 * @type {<E>(path: string, refusal: E) => Effect<ReadWhole, never, ParseError | E>}
 */
const refusedModule = (path, refusal) => step(readSource(path), text =>
    pureError(looseEquality(toArray(tokensOf(path, text))) ?? refusal))

/**
 * An import whose file is not there. The path is relative to the importing
 * file, and nothing is added to it, so a name without an extension is the
 * likely mistake.
 *
 * @type {(specifier: string) => string}
 */
const notFound = specifier => {
    const last = specifier.slice(specifier.lastIndexOf('/') + 1)
    const named = last === '' || last.includes('.')
    return `imported file not found: "${specifier}"; ${named
        ? 'check the path, which is relative to this file'
        : `write the full file name with its extension, such as "${specifier}.f.js"`}`
}

/**
 * Resolve a root filesystem name or an admitted source import through its host.
 * A null parent denotes a literal CLI path; imports use the parent's identity.
 *
 * @type {(name: string, parent: string | null, json: boolean, path: string) => Effect<ResolveFileModule, _Source, ParseError>}
 */
const sourceAt = (name, parent, json, path) => {
    const located = catchStep(resolveFileModule(name, parent), e =>
        pureError(_fileError(path)(
            !isNotFound(e) ? `module resolution failed: ${errorMessage(e)}`
                : parent === null ? 'file not found'
                : notFound(name))))
    return mapStep(located, location => ({ ...location, json }))
}

/** Root names are filesystem paths, never import specifiers. @type {(path: string) => Effect<ResolveFileModule, _Source, ParseError>} */
export const _rootSource = path => sourceAt(path, null, path.endsWith('.json'), path)

/** Import selections are required data fields; `null` selects the whole module. @type {(source: AstImport | _ImportSource) => string | null} */
const importName = source => {
    const name = entry(source, 'name')
    assert(name !== undefined)
    return name
}

/** @type {(source: _Source) => (imported: AstImport) => (sources: readonly _ImportSource[]) => Effect<ResolveFileModule, readonly _ImportSource[], ParseError>} */
const importSource = ({ id, path }) => imported => sources => {
    const { specifier, json } = imported
    const name = importName(imported)
    return mapStep(sourceAt(specifier, id, json, path), source => [...sources, { ...source, name }])
}

/**
 * Admit original source spellings before host resolution or dependency loading.
 * Both compiler paths accept portable URL-path spellings. Encoded %3F/%23
 * remain filename characters.
 * The portable segment guard is admission only: the host receives the original
 * specifier and the importer identity, never a prejoined filesystem path.
 *
 * @type {(source: _Source) => (imports: readonly AstImport[]) => Effect<ResolveFileModule, readonly _ImportSource[], ParseError>}
 */
export const _importSources = source => imports => {
    const { path } = source
    const unsupported = imports.find(({ specifier }) => specifierKind(specifier) === 'bare')
    if (unsupported !== undefined) {
        return pureError(_fileError(path)(`unsupported import specifier "${unsupported.specifier}": expected ./, ../, or /; packages and Node.js modules cannot be imported by name`))
    }
    const invalid = imports.find(({ specifier }) => decodeImportPath(specifier) === null)
    if (invalid !== undefined) {
        return pureError(_fileError(path)(`invalid module specifier: ${invalid.specifier}`))
    }
    return foldStep(pureOk(imports), [], importSource(source))
}


/**
 * The disagreement between an import's attribute and the file's extension,
 * or `null`. JavaScript refuses a `.json` file imported without
 * `with { type: "json" }`, so that data a program did not declare cannot
 * stand where it expects a module, and any other file imported with it,
 * since the attribute declares a file's type and never reinterprets the
 * file; so does this. Exported for the EDAG linker, which refuses the same
 * way; the `_` says linkage.
 *
 * @type {(source: _Source) => ParseError | null}
 */
export const _attributeError = ({ path, json }) => {
    const isJson = path.endsWith('.json')
    if (json === isJson) { return null }
    return _fileError(path)(isJson ? 'a JSON module needs the import attribute with { type: "json" }' : 'only a JSON module is imported with { type: "json" }')
}

/** A missing selected export, shared by the value and EDAG linkers. @type {(source: _ImportSource) => ParseError} */
export const _missingExport = source => _fileError(source.path)(`module has no ${importName(source)} export`)


/**
 * A JSON document is a value, not a module: it imports nothing and names
 * nothing, so it needs no AST and no evaluation — `fjs/media/json` reads it
 * and the value is the result.
 *
 * That reader reports where it failed as an offset in its message rather
 * than as metadata, so the `ParseError` has none and `fjs/compiler`'s `compile`
 * names the file instead of a line and column. Exported for the EDAG
 * linker, as `_parseModule` is.
 *
 * @type {(path: string) => Effect<ReadWhole, JsonUnknown, ParseError>}
 */
export const _parseJson = path => step(
    readSource(path),
    text => {
        const json = jsonParse(text)
        return pure(json[0] === 'error' ? error(_fileError(path)(json[1])) : json)
    })

/**
 * A module recorded complete under its identity, and the import chain left as
 * it was before the module was entered.
 *
 * @template T
 * @param {string} id
 * @param {_Context<T>} context
 * @returns {(module: T) => readonly [_Context<T>, T]}
 */
const completed = (id, context) => module => [{
    complete: setReplace(id)(module)(context.complete),
    stack: remove(id)(context.stack),
    latest: module,
}, module]

/**
 * The walk both compiler paths load a program by, `load` deciding what a
 * module becomes. A source's import attribute is checked before its file's
 * state: a file met before is refused all the same when this import misspells
 * it. A module met again while it is still being entered is a cycle; one
 * already complete is reused as it was, so a diamond of imports joins at one
 * module. Each import's selected export is required, even where nothing uses
 * it, before the next import is loaded, and its absence is reported against
 * the imported file.
 *
 * Exported for the represented interpreter in `../transpiler` and the EDAG
 * linker in `../edag`; the `_` says linkage.
 *
 * @template T
 * @template S
 * @template E
 * @param {_Load<T, S, E>} load
 * @returns {(source: _Source) => (context: _Context<T>) => Effect<ReadWhole | ResolveFileModule, readonly [_Context<T>, T], ParseError | E>}
 */
export const _walk = load => {
    /** @typedef {{ readonly context: _Context<T>, readonly imports: List<S> }} Imports the walk so far, and the bindings of the imports loaded so far, newest first */
    /** @type {(source: _Source) => (context: _Context<T>) => Effect<ReadWhole | ResolveFileModule, readonly [_Context<T>, T], ParseError | E>} */
    const walk = source => context => {
        const { id, path, json } = source
        const mismatch = _attributeError(source)
        if (mismatch !== null) { return pureError(mismatch) }
        if (contains(id)(context.stack)) { return pureError(_fileError(path)('circular dependency')) }
        const done = at(id)(context.complete)
        if (done !== null) { return pureOk([context, done]) }
        const entered = { ...context, stack: add(id)(context.stack) }
        if (json) { return mapStep(_parseJson(path), value => completed(id, entered)(load.json(value, entered.latest))) }
        /** @type {(source: _ImportSource) => (state: Imports) => Effect<ReadWhole | ResolveFileModule, Imports, ParseError | E>} */
        const walkImport = source => ({ context, imports }) => step(walk(source)(context), ([next, module]) => {
            const selected = load.select(module, importName(source))
            return selected === undefined
                ? pureError(_missingExport(source))
                : pureOk({ context: next, imports: { first: selected, tail: imports } })
        })
        const parsed = history(_parseModule(path))
        const loaded = historyStep(parsed, module => foldStep(_importSources(source)(module.imports), { context: entered, imports: null }, walkImport))
        const initialized = historyStep(loaded, ({ context: { latest }, imports }, module) => {
            const made = load.module(source, toArray(imports).toReversed(), module, latest)
            return made[0] === 'ok' ? pureOk(made[1]) : refusedModule(path, made[1])
        })
        return mapStep(initialized, ([value, { context: next }]) => completed(id, next)(value))
    }
    return walk
}

/** JSON has no function leaves, so the function hook is unreachable. */
const jsonLiteral = fromValue(todo)

/**
 * A JSON document's value as an EDAG: a tree with JSON's leaves, its
 * members in the order the reader built them. Both compiler paths read a
 * JSON document as a value, a root and a `.json` import alike.
 *
 * `fromValue` allows arbitrary hook expressions. JSON never reaches its hook,
 * so only literal value nodes are constructed and the narrower cast holds.
 *
 * @type {(value: JsonUnknown) => EdagValue}
 */
export const jsonValue = value => /** @type {EdagValue} */ (jsonLiteral(value))

/**
 * A JSON document imported `with { type: "json" }`, as a module: its value
 * under `default`, the module both compiler paths' `_Load`s build. Exported
 * for them; the `_` says linkage.
 *
 * @type {(value: JsonUnknown) => ValueObject}
 */
export const _jsonModule = value => ['{}', [[':', 'default', jsonValue(value)]]]

/**
 * {@link _program} over the modules earlier programs completed, `complete`,
 * answering the program together with those modules and the ones it
 * completed itself: a module met in `complete` is reused as it was, as one
 * met twice within a program is, so a caller that walks many programs of one
 * tree reads, parses and loads each module once. `null` is no modules. A
 * JSON root completes none.
 *
 * Exported for the EDAG linker in `../edag`; the `_` says linkage.
 *
 * @template {Operation} O
 * @template T, S, E, LE, R
 * @param {Effect<O, _Load<T, S, E>, LE>} loader
 * @param {(module: T) => R} finish
 * @returns {(path: string, complete: _Context<T>['complete']) => Effect<O | ReadWhole | ResolveFileModule, readonly [_Context<T>['complete'], EdagValue | R], ParseError | E | LE>}
 */
export const _programOver = (loader, finish) => {
    /** @type {(source: _Source, complete: _Context<T>['complete']) => Effect<O | ReadWhole | ResolveFileModule, readonly [_Context<T>['complete'], R], ParseError | E | LE>} */
    const walked = (source, complete) => {
        const walk = step(loader, load => _walk(load)(source)({ complete, stack: noIds, latest: null }))
        return mapStep(walk, ([context, module]) => [context.complete, finish(module)])
    }
    /** @type {(complete: _Context<T>['complete']) => (source: _Source) => Effect<O | ReadWhole | ResolveFileModule, readonly [_Context<T>['complete'], EdagValue | R], ParseError | E | LE>} */
    const route = complete => source => source.json
        // The CLI extension selects JSON input even when realpath follows an
        // alias to a differently named file. Import attributes still use the
        // target path.
        ? mapStep(_parseJson(source.path), value => [complete, jsonValue(value)])
        : walked(source, complete)
    return (path, complete) => step(_rootSource(path), route(complete))
}

/**
 * The program at the root `path`: the route both compiler paths take. A
 * `.json` root is a document, its value through {@link jsonValue}; a module
 * root is walked with the `_Load` the `loader` effect yields, and the walked
 * module passed through `finish`. `loader` runs only for a module root, so a
 * JSON document never loads what a module needs — the interpreter's runtime.
 *
 * Exported for the EDAG linker in `../edag` and the represented interpreter in
 * `../transpiler`; the `_` says linkage.
 *
 * @template {Operation} O
 * @template T, S, E, LE, R
 * @param {Effect<O, _Load<T, S, E>, LE>} loader
 * @param {(module: T) => R} finish
 * @returns {(path: string) => Effect<O | ReadWhole | ResolveFileModule, EdagValue | R, ParseError | E | LE>}
 */
export const _program = (loader, finish) => {
    const over = _programOver(loader, finish)
    return path => mapStep(over(path, null), ([, program]) => program)
}
