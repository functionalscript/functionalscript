/**
 * `fjs compile`: a FunctionalScript module read, its imports resolved and
 * inlined, and written out in the language the output name declares — JSON
 * for `.json`, normalized DataJS for `.data.js`, FunctionalScript for any
 * other `.js`, the EDAG the program compiles to for `.edag.data.js` (a
 * DataJS document of the graph), or a generated Rust module calling the
 * `nanvm-lib` API for `.rs`
 * ([fjs-nanvm-integration](../../todo/fjs-nanvm-integration.md)). An output
 * whose extension declares no such language is refused. With no arguments
 * it is the check instead: every authored `.f.js` under the current
 * directory compiled and nothing written ({@link check}).
 *
 * Every output is also available as **marked text** — the same text with the
 * kind of each keyword, literal, string and number its writer spelled — which
 * the demo pages colour from. {@link _compileMarked} renders those runs.
 * {@link compileFile} selects the plain printers for Rust and JavaScript files.
 *
 * @module
 *
 * @import { List } from '../types/list/types.ts'
 * @import { Chunk, Marked } from '../text/marked/types.ts'
 * @import { Result } from '../types/result/types.ts'
 * @import { Unknown } from '../media/datajs/types.ts'
 * @import { _Checked, _CompileOp, _OutputWriter, OutputRefusal, RuntimeLoad } from './types.ts'
 * @import { _Linked } from './edag/types.ts'
 * @import { ParseError } from './parser/types.ts'
 * @import { SourceError } from './transpiler/types.ts'
 * @import { Exp } from '../edag/types.ts'
 * @import { Refusal } from '../edag/to_fast/source/types.ts'
 * @import { EdagValue } from '../edag/value/types.ts'
 * @import { Effect, IoChannel, IoError } from '../effects/types.ts'
 * @import { Env, Program, ReadWhole, ResolveFileModule, Write } from '../effects/node/types.ts'
 */

import { _transpileDefault, interpret, noRuntime as transpilerNoRuntime, runtimeAt } from './transpiler/module.f.js'
import { ownBodies } from '../edag/value/function/module.f.js'
import { errorLocation } from './parser/module.f.js'
import { _origin, resolve, resolveOver } from './edag/module.f.js'
import { linkTogether } from './edag/together/module.f.js'
import { toRustMarkedOver, toRustOver } from './rust/runtime/module.f.js'
import { _numberSerialize, tryJsonMarked, tryMarked } from '../media/datajs/serializer/module.f.js'
import { tryMarked as fjsMarked, tryModuleLocated, tryModuleMarked, tryModuleStringify, tryModuleStringifyLocated, tryStringify as fjsStringify, unlocated } from './serializer/module.f.js'
import { arrayWrap, boolSerialize, colon, nullSerialize, objectWrap, stringSerialize } from '../media/json/serializer/module.f.js'
import { identity } from '../types/function/module.f.js'
import { flat, map } from '../types/list/module.f.js'
import { error, mapOk, ok, okThen } from '../types/result/module.f.js'
import { concat } from '../types/string/module.f.js'
import { serialize as bigintSerialize } from '../types/bigint/module.f.js'
import { sort } from '../types/object/module.f.js'
import { catchStep, errorMessage, foldStep, ioError, mapStep, pureError, pureOk, resultMapStep, resultStep, step } from '../effects/module.f.js'
import { error as errorLine, errorExit, exitStep, log, writeFiles } from '../effects/node/module.f.js'
import { allFiles, sourceRoot } from '../dev/module.f.js'
import { chunksText, toText } from '../text/marked/module.f.js'

const { entries } = Object

// ── the route ─────────────────────────────────────────────────────────────────

/** Whether an output name ends with one of the suffixes. @type {(suffixes: readonly string[]) => (outputFileName: string) => boolean} */
const named = suffixes => outputFileName => suffixes.some(suffix => outputFileName.endsWith(suffix))

/**
 * Whether an output name asks for the EDAG: `.edag.data.js` or
 * `.edag.data.mjs`, a DataJS document like the DataJS output, so the
 * extension alone cannot tell them apart and the infix says which graph it
 * holds. Tested before {@link isDataJs}, whose suffix it ends with.
 *
 * Two names and no more, where {@link isFjs} takes every JavaScript name:
 * the EDAG is a specialized intermediate artifact, so what reaches it is
 * asked for exactly, never fallen into. And it is a DataJS document — a
 * document *of* a graph, not a program — so `.data` is the infix it belongs
 * under. It was `.edag.f.js` while every JavaScript name was written as
 * DataJS, which was wrong on both counts: it spent the language's own
 * extension on a data artifact, and it read as `.edag` modifying
 * FunctionalScript rather than DataJS. That spelling is retired and is now a
 * JavaScript name like any other, which the FunctionalScript writer takes —
 * no rule of its own, since a rule of its own is what this route is built
 * without.
 *
 * @type {(outputFileName: string) => boolean}
 */
const isEdag = named(['.edag.data.js', '.edag.data.mjs'])

/**
 * Whether an output name asks for DataJS: the two extensions its
 * specification recognizes
 * ([spec/datajs](../../spec/datajs/README.md#files-and-media-type)). `.d.js`
 * was DJS's spelling and went with the name, so it is a JavaScript module
 * like any other here and takes the writer {@link isFjs} names.
 *
 * Tested before {@link isFjs}, whose suffix it ends with: a DataJS document
 * is FunctionalScript too, so the narrower name is what picks the narrower
 * writer, the one that refuses a function.
 *
 * @type {(outputFileName: string) => boolean}
 */
const isDataJs = named(['.data.js', '.data.mjs'])

/**
 * Whether an output name asks for FunctionalScript: any JavaScript module,
 * since that is what a FunctionalScript module is. `.f.js` says which subset
 * a *source* file keeps to, and needs no rule here: an output the compiler
 * writes is in that subset whatever it is called.
 *
 * @type {(outputFileName: string) => boolean}
 */
const isFjs = named(['.js', '.mjs'])

/**
 * The program at `path` as the text of its EDAG: linked by `./edag` into
 * one graph, and written as a DataJS document in normalized form — the
 * graph is arrays, strings and numbers, and a node two references reach is
 * hoisted into a `const` as any shared node is, so the document reads back
 * as the same graph. The writer refuses nothing an EDAG holds.
 *
 * @type {(path: string) => Effect<ReadWhole | ResolveFileModule, Result<Marked, string>, ParseError>}
 */
const edagText = path => mapStep(resolve(path), tryMarked)

/**
 * A code output of the module at `path`: `write` of what the module
 * initializes to, its value or what it throws.
 *
 * The value is the module interpreted under the runtime `load` answers and
 * precomputed as it loaded ([`./transpiler`](./transpiler/module.f.js)),
 * its functions over bodies of their own: nothing of its initialization is
 * left to run, and what its functions compute the same way in every call
 * is computed. A module whose initialization fails, its own or an
 * import's, is as much computed: the output is a `throw` of the value it
 * failed with, and nothing else of the program. A module the interpreter
 * refuses is the input's failure, and a value the writer has no spelling
 * for is the output's: no other text is written in place of either.
 *
 * @template T
 * @param {RuntimeLoad} load
 * @param {(value: Exp) => Result<T, string>} write
 * @returns {_OutputWriter<T>}
 */
const valueText = (load, write) => path => resultStep(
    interpret(load)(path),
    /** @type {(result: Result<EdagValue, SourceError>) => Effect<ReadWhole | ResolveFileModule, Result<T, string>, SourceError>} */
    (result) => {
        const [kind, value] = result
        if (kind === 'ok') { return pureOk(write(ownBodies(value))) }
        return 'thrown' in value ? pureOk(write(['throw', ownBodies(value.thrown)])) : pureError(value)
    })

/**
 * The program at `path` as the text of the FunctionalScript module it is:
 * linked by `./edag` into one graph, the same as {@link edagText}, and
 * written back as source by `./serializer`. This route does not evaluate
 * the module — it rewrites the graph — so a module holding a function
 * compiles, and one whose value the readers would refuse, a read of
 * `null`, compiles too, the failure being the program's to make when it
 * runs. A refusal says it is the output's, since the module itself was
 * accepted, and then what the writer has no spelling for.
 *
 * @template T
 * @param {(graph: Exp) => Result<T, string>} value
 * @param {(graph: Exp) => Result<T, string>} module
 * @param {(graph: Exp) => Result<T, Refusal>} located
 * @returns {(load: RuntimeLoad, graph: boolean) => _OutputWriter<T>}
 */
const fjsWriter = (value, module, located) => (load, graph) => path => {
    const json = path.endsWith('.json')
    if (!graph) { return valueText(load, json ? value : module)(path) }
    return mapStep(resolveOver(path, null), ([linked, root]) => {
        const written = json ? unlocated(value(root)) : located(root)
        if (written[0] === 'ok') { return written }
        const [reason, node] = written[1]
        return error(`cannot write as FunctionalScript: ${reason}${_origin(linked, node)}`)
    })
}

/**
 * Write the default export of a module, or the whole document for a direct
 * JSON input. Input language decides the boundary, never an object's keys.
 * A module is interpreted under the runtime `load` answers, loaded then and
 * not before, so a JSON input never loads it.
 *
 * @type {(write: (value: Unknown) => Result<Marked, string>) => (load: RuntimeLoad) => (path: string) => Effect<ReadWhole | ResolveFileModule, Result<Marked, string>, SourceError>}
 */
const dataText = write => load => path => mapStep(_transpileDefault(load)(path), okThen(write))

/**
 * JSON of a module's default export. A module without one has the value
 * `undefined`, so that is what the refusal says first.
 *
 * @type {(value: Unknown) => Result<Marked, string>}
 */
const jsonMarked = value => value === undefined
    ? error('the module has no `export default`, or it is `undefined`, which JSON cannot hold')
    : tryJsonMarked(value)

/**
 * The text an output name asks for, from the input, or `null` when the name
 * declares no language this compiler writes. An output is the language its
 * extension names, as an input is, matched by the longest suffix first, so
 * that `x.edag.data.js` is the EDAG route, `x.data.js` the DataJS one, and
 * `x.js` FunctionalScript. The three are nested rather than disjoint — every
 * DataJS document is a JavaScript module, and so is the EDAG's — so the
 * order is what picks the narrowest writer the name asks for.
 *
 * A refusal of the output — a value JSON cannot spell, a graph the
 * FunctionalScript writer has no spelling for, a node shape the Rust printer
 * has no `nanvm-lib` spelling for — is the inner `Result`; a failure of the
 * input is the effect's; and a name with no language here is neither, since
 * there is nothing to read the input for.
 *
 * A code output, `.js` or `.rs`, is written from the module's value
 * ({@link valueText}); `graph` asks for the program as written instead,
 * for a caller whose subject is the writer or the VM that runs what it
 * writes, where a module computed ahead would leave nothing to look at.
 *
 * A `.rs` output carries the runtime whose graph is `runtime`, pruned to
 * what the module uses ([`./rust/runtime`](./rust/runtime/module.f.js));
 * with none it is the module alone, and one that reads a built-in is
 * refused.
 *
 * @template T
 * @param {(runtime: Exp | undefined) => (root: Exp) => Result<T, string>} rust
 * @param {(load: RuntimeLoad, graph: boolean) => _OutputWriter<T>} js
 * @param {(write: _OutputWriter<Marked>) => _OutputWriter<T>} fromMarked
 * @returns {(load: RuntimeLoad, graph?: boolean, runtime?: Exp) => (outputFileName: string) => _OutputWriter<T> | null}
 */
const output = (rust, js, fromMarked) => (load, graph = false, runtime = undefined) => {
    const module = rust(runtime)
    return outputFileName => {
        if (outputFileName.endsWith('.json')) { return fromMarked(dataText(jsonMarked)(load)) }
        if (isEdag(outputFileName)) { return fromMarked(edagText) }
        if (isDataJs(outputFileName)) { return fromMarked(dataText(tryMarked)(load)) }
        if (isFjs(outputFileName)) { return js(load, graph) }
        if (outputFileName.endsWith('.rs')) {
            return graph ? path => mapStep(resolve(path), module) : valueText(load, module)
        }
        return null
    }
}

const outputMarked = output(toRustMarkedOver, fjsWriter(fjsMarked, tryModuleMarked, tryModuleLocated), identity)
const textResult = mapOk(toText)

/** Plain output for files, including the caller's choice of Rust target.
 * @type {(load: RuntimeLoad, graph?: boolean, runtime?: Exp) => (outputFileName: string) => _OutputWriter<string> | null} */
export const outputText = output(toRustOver, fjsWriter(fjsStringify, tryModuleStringify, tryModuleStringifyLocated),
    write => path => mapStep(write(path), textResult))

/**
 * Why an output name is refused: it names no language, so there is no
 * writing it — the alternative, falling through to one of the writers,
 * would answer a name the compiler does not understand with a document in a
 * language the name does not declare.
 */
const unknownOutput = 'no output language for this extension: expected .json, .rs, .js, .mjs, .data.js, .data.mjs, .edag.data.js or .edag.data.mjs'

// ── the proofs' dump ──────────────────────────────────────────────────────────

/** @type {(value: Unknown) => List<Chunk>} */
const treeValue = value => {
    switch (typeof value) {
        case 'boolean': { return boolSerialize(value) }
        case 'string': { return stringSerialize(value) }
        case 'number': { return _numberSerialize(value) }
        case 'bigint': { return [bigintSerialize(value)] }
        case 'undefined': { return ['undefined'] }
        default: {
            if (value === null) { return nullSerialize }
            /** @type {(member: readonly [string, Unknown]) => List<Chunk>} */
            const treeMember = ([key, member]) => flat([stringSerialize(key), colon, treeValue(member)])
            return value instanceof Array
                ? arrayWrap(map(treeValue)(value))
                : objectWrap(map(treeMember)(sort(entries(value))))
        }
    }
}

/**
 * A value as one line a proof can pin: JSON's shape over the compiler's
 * leaves, with an object's members sorted by key. Neither output above is
 * that line — the module output hoists a shared node and keeps the members'
 * order, and the JSON output refuses what JSON cannot spell — so this walk
 * writes a shared node wherever it is reached, a bigint with its `n`, a
 * number as DataJS spells it, and `undefined` as a leaf, a member holding
 * it included. Nothing but proofs read it, which the `_` says: the token
 * streams and syntax trees they compare carry bigints, which
 * `JSON.stringify` cannot write.
 *
 * @type {(value: Unknown) => string}
 */
export const _stringifyTree = value => chunksText(treeValue(value))

// ── the command ───────────────────────────────────────────────────────────────

/**
 * The `path:line:column - error: message` line a failed compile reports:
 * where the error is, as far as {@link errorLocation} knows it, then the
 * message. One spelling for the command and the check, so a diagnostic reads
 * the same whichever asked for it.
 *
 * @type {(inputFileName: string) => (parseError: ParseError) => string}
 */
const diagnostic = inputFileName => parseError =>
    `${errorLocation(inputFileName)(parseError)} - error: ${parseError.message}`

/**
 * Whether a path is authored FunctionalScript the compiler promises to
 * accept: the stage-2 `.f.js` marker
 * ([`README.md`](./README.md#stage-2-mark-compiler-compatible-functionalscript)).
 * An `.f.mjs` states the intent and makes no such promise, so the check
 * leaves it alone.
 *
 * @type {(path: string) => boolean}
 */
const isAuthored = path => path.endsWith('.f.js')

/**
 * Checks one `.f.js`: linked by `./edag` into its graph, as every output
 * begins, and nothing written. It is linked over the modules linked before
 * it, so a module many files import is read, parsed and lowered once in a
 * run, not once per importer. A refusal is reported on `stderr` where the
 * command would report it, and counted rather than returned, so the check
 * goes on to the next file and a run names every file that fails, not the
 * first.
 *
 * @type {(path: string) => (count: _Checked) => Effect<ReadWhole | ResolveFileModule | Write, _Checked, IoChannel>}
 */
const checkOne = path => ({ checked, refused, linked }) => resultStep(
    resolveOver(path, linked),
    result => result[0] === 'ok'
        ? pureOk({ checked: checked + 1, refused, linked: result[1][0] })
        : mapStep(errorLine(diagnostic(path)(result[1])), () => ({ checked: checked + 1, refused: refused + 1, linked })))

/**
 * Checks the files at `paths` in their order, over the modules of all of
 * them, linked first and at the same time where the host can. That link
 * decides nothing: a file it could not make is read again by its own check,
 * which says why, and on a host that cannot do it every file is.
 *
 * @type {(paths: readonly string[]) => Effect<_CompileOp, _Checked, IoChannel>}
 */
const checkAll = paths => {
    const together = linkTogether(paths)
    const linkedFirst = catchStep(together, () => pureOk(/** @type {_Linked} */ (null)))
    return step(linkedFirst, linked =>
        foldStep(pureOk(paths), /** @type {_Checked} */ ({ checked: 0, refused: 0, linked }), checkOne))
}

/**
 * `fjs compile` with no arguments: every `.f.js` under the source root —
 * `INIT_CWD` under `npm run`, the current directory otherwise, hidden
 * entries and `node_modules` skipped, as the test runner discovers proofs —
 * compiled by the pipeline every output shares and written nowhere. The
 * `.f.js` extension promises that the compiler of the same revision accepts
 * the module, and `tsc` cannot keep that promise for it, so this is the
 * check that does.
 *
 * Every refusal is reported as the command reports one, then one line counts
 * them. Exit `0` with `.f.js: N checked` on `stdout` when every file
 * compiles — the count is the evidence that the walk found the files it was
 * meant to — and `1` when one was refused or the tree could not be read.
 *
 * @type {(env: Env) => Effect<_CompileOp, 0, number>}
 */
const check = env => resultStep(
    step(allFiles(sourceRoot(env), isAuthored), checkAll),
    result => {
        if (result[0] === 'error') { return errorExit(errorMessage(result[1])) }
        const { checked, refused } = result[1]
        // Bound rather than returned inline, as `exitStep` binds its two
        // branches: `Effect<Write, 0, never>` and `Effect<Write, never, number>`
        // are both this type, and the conditional alone infers neither. The
        // summary's own write outcome is discarded as `errorExit` discards its
        // report's: the check has passed, and a `stdout` that would not take
        // the line is not a refused module.
        /** @type {Effect<Write, 0, number>} */
        const code = refused === 0
            ? resultMapStep(log(`.f.js: ${checked} checked`), () => ok(0))
            : errorExit(`.f.js: ${checked} checked, ${refused} refused`)
        return code
    })

/**
 * A compile refused, on the channel every operation reports on, so that a
 * program sequencing {@link compileFile} reads a diagnostic as it reads a
 * host failure — and `exitStep` prints it as `fjs compile` always has.
 *
 * @type {(message: string) => Effect<never, never, IoError>}
 */
const refused = message => pureError(ioError({ message }))

/**
 * A raw refusal beside its CLI diagnostic, and the source error it reports
 * when there is one: where in the module the refusal is.
 *
 * @type {(message: string, diagnostic: string, source?: SourceError | null) => Result<never, OutputRefusal>}
 */
const refusal = (message, diagnostic, source = null) => error([message, diagnostic, source])

/**
 * The output `outputFileName` asks for from the module `inputFileName`, as
 * rendered by `route`, or the diagnostic for an unrecognized extension,
 * a source error, or a refused output. A refusal is `[message, diagnostic, source]`: the message
 * alone, which a page shows beside the output it is about; the line the
 * command prints, which adds where the refusal is; and, for a refusal of the
 * module rather than of the output, the source error itself, whose token a
 * page can mark in the module's text. It is the whole of the compile but
 * its tail, the directory and the write, so a page that shows what
 * `fjs compile` writes runs this and the text it shows is the file's, which
 * its proof pins. Exported for linkage, as the other `_` exports are.
 *
 * @template T
 * @param {(name: string) => _OutputWriter<T> | null} route
 * @returns {(inputFileName: string, outputFileName: string) => Effect<ReadWhole | ResolveFileModule, Result<T, OutputRefusal>, never>}
 */
const outputAt = route => (inputFileName, outputFileName) => {
    const text = route(outputFileName)
    if (text === null) {
        return pureOk(refusal(unknownOutput, `${outputFileName} - error: ${unknownOutput}`))
    }
    return resultStep(
        text(inputFileName),
        /** @type {(result: Result<Result<T, string>, SourceError>) => Effect<never, Result<T, OutputRefusal>, never>} */
        (result) => {
            const [kind, value] = result
            if (kind === 'error') { return pureOk(refusal(value.message, diagnostic(inputFileName)(value), value)) }
            const [tag, content] = value
            return pureOk(tag === 'error' ? refusal(content, `${outputFileName} - error: ${content}`) : ok(content))
        })
}

/**
 * The highlighted output used by the compiler demos.
 * @param {RuntimeLoad} load
 * @param {boolean} [graph]
 * @param {Exp} [runtime]
 */
export const _outputMarked = (load, graph = false, runtime = undefined) => outputAt(outputMarked(load, graph, runtime))

/** Keep the CLI diagnostic when compilation is refused.
 * @type {<T>(result: Result<T, OutputRefusal>) => Result<T, string>}
 */
const compileResult = result => {
    const [tag, value] = result
    if (tag === 'error') {
        const [, diagnostic] = value
        return error(diagnostic)
    }
    return result
}

/**
 * {@link _outputMarked} with a refusal as the line the command prints.
 *
 * @type {(load: RuntimeLoad, graph: boolean, runtime?: Exp) => (inputFileName: string, outputFileName: string) => Effect<ReadWhole | ResolveFileModule, Result<Marked, string>, never>}
 */
export const _compileMarked = (load, graph, runtime = undefined) => {
    const write = _outputMarked(load, graph, runtime)
    return (inputFileName, outputFileName) => mapStep(write(inputFileName, outputFileName), compileResult)
}

/**
 * The path to the authored common runtime in the package at `packageRoot`.
 *
 * @type {(packageRoot: string) => string}
 */
export const runtimeSource = packageRoot => `${packageRoot}/fjs/js/runtime/module.f.js`

/** Load the runtime from a caller's package tree. @type {(packageRoot: string) => RuntimeLoad} */
export const packageRuntime = packageRoot => runtimeAt(runtimeSource(packageRoot))

export const noRuntime = transpilerNoRuntime

/**
 * Compiles the FunctionalScript module `inputFileName` into `outputFileName`,
 * in the language the output's extension declares — what {@link compileWithRuntime} does
 * with two arguments, as one effect a program can sequence: `fjs/nanvm/harness`
 * compiles every harness fixture through it, from the graph and under
 * {@link noRuntime}, since that route interprets nothing. The output's directory is created
 * first. A failure is the diagnostic the command prints, carried as the
 * message of an `IoError`: an output extension naming no language, a parse
 * error, or a refused output, each as {@link compileWithRuntime} describes.
 *
 * `graph` asks for a code output of the program as written, not of its
 * value ({@link _outputMarked}).
 *
 * `runtime` is the graph of the runtime a `.rs` output carries, pruned to
 * what the module uses; with none a module that reads a built-in is
 * refused. It is prepared once, for every file compiled after.
 *
 * @type {(load: RuntimeLoad, graph?: boolean, runtime?: Exp) => (inputFileName: string, outputFileName: string) => Effect<_CompileOp, void, IoChannel>}
 */
export const compileFile = (load, graph = false, runtime = undefined) => {
    const write = outputAt(outputText(load, graph, runtime))
    return (inputFileName, outputFileName) => step(
        write(inputFileName, outputFileName),
        /** @type {(result: Result<string, OutputRefusal>) => Effect<_CompileOp, void, IoChannel>} */
        (result) => {
            const [tag, value] = compileResult(result)
            return tag === 'error' ? refused(value) : writeFiles([[outputFileName, value]])
        })
}

/**
 * Compiles the FunctionalScript module `args[0]` into `args[1]`, in the
 * language `args[1]`'s extension declares: JSON for `.json`, a generated
 * Rust module calling the `nanvm-lib` API for `.rs`, the program's EDAG for
 * `.edag.data.js` and `.edag.data.mjs`, a DataJS document for `.data.js`
 * and `.data.mjs`, and a FunctionalScript module for every other `.js` and
 * `.mjs`. A data output and a code output interpret the module under the
 * runtime supplied by `load`. The EDAG output writes the linked graph. A code
 * output is the module's value, initialized and precomputed
 * ({@link valueText}), or the program as written where it has none.
 * Each of the three module outputs is in normalized form — one line, shared
 * nodes hoisted into `$0`, `$1`, … and an object's members in the order the
 * module gave them. FunctionalScript uses that same counter for parameters
 * and constants across all scopes, skipping reserved export names.
 * The DataJS and JSON outputs are the default export
 * (the document itself for a direct JSON input); the FunctionalScript output
 * is the linked graph written back as source, preserving functions and
 * initialization code; the EDAG output is
 * that graph, including the module's complete export object, as a DataJS
 * document; and the `.rs` output prints it as `let`
 * bindings and a `pub fn module() -> Any`
 * that builds the runtime value it reads, using NaNVM’s concrete values.
 *
 * The output's directory is created first, so a compile can write into a
 * directory that does not exist yet — a deleted `gen.*` directory, say.
 *
 * With no arguments it is {@link check} instead: every `.f.js` under the
 * source root compiled and nothing written.
 *
 * Returns the process exit code: `0` once the output file is written, `1` on
 * every failure — one argument or more than two, an output extension naming no
 * language,
 * a missing input file, a parse error, a `.json` output asked of a value
 * JSON cannot spell, a `.js` output asked of a graph the writer has no
 * spelling for, an EDAG asked of a program whose export does not reach every
 * import and `const`, or a `.rs` output asked of a node shape it has no
 * `nanvm-lib` spelling for — so a caller can detect a failed compile from the
 * exit status alone. A refused output is reported against the output file,
 * since the module itself is sound; a refused program is reported against
 * the input, as a parse error is.
 *
 * `runtime` is the graph of the runtime `load` answers, which a `.rs`
 * output carries ({@link compileFile}).
 *
 * @type {(load: RuntimeLoad, runtime?: Exp) => Program<_CompileOp>}
 */
export const compileWithRuntime = (load, runtime = undefined) => ({ args, env }) => {
    if (args.length === 0) {
        return check(env)
    }
    if (args.length < 2) {
        return errorExit('Error: Requires 2 arguments: fjs compile <input> <output>')
    }
    if (args.length > 2) {
        return errorExit(`Error: unexpected argument ${args[2]}: fjs compile <input> <output>`)
    }
    return exitStep(compileFile(load, false, runtime)(args[0], args[1]))
}
