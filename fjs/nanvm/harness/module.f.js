/**
 * Writes the compiled `nanvm-harness` fixtures: every `.mjs` directly in
 * `nanvm/harness/fixtures/` compiled through the compiler's Rust output into
 * `nanvm/harness/gen.fixtures/<name>.native.rs`, named after its Rust
 * module, in the native form, and `gen.fixtures/mod.rs` including each
 * under the VM the harness runs — so the directory is the list of
 * fixtures, and a new one is one file. `src/lib.rs` reaches the whole set
 * through one `#[path]` to that `mod.rs`.
 *
 * The thin effectful shell beside [`../update`](../update/module.f.js),
 * invoked from `gen` so the CI drift check regenerates the files on every
 * pull request and fails when a committed copy is stale. The name rule and
 * the `mod.rs` text are pure exports; the walk, the compiles and the writes
 * are the one effect {@link generateFixtures} sequences.
 *
 * The names are sorted by Rust module name with `string.cmp`: `readdir`
 * answers in the file system's order, which differs between hosts, and a
 * `mod.rs` written in that order would fail the drift check with no source
 * change. The Rust name rather than the file name because `rustfmt` orders
 * `mod` lines by it, and `function_scope` follows `function` where
 * `function-scope.mjs` precedes `function.mjs`.
 *
 * @module
 *
 * @import { IoChannel, NodeProgram, Readdir } from '../../effects/node/types.ts'
 * @import { Effect } from '../../effects/types.ts'
 * @import { _CompileOp } from '../../compiler/types.ts'
 * @import { Object as HostObject } from '../../edag/host/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Exp } from '../../edag/types.ts'
 */

import { compileFile, noRuntime } from '../../compiler/module.f.js'
import { interpret } from '../../compiler/transpiler/module.f.js'
import { resolve } from '../../compiler/edag/module.f.js'
import { attemptStep, forEachStep, history, historyStep, ioError, mapStep, pureError, pureOk, step } from '../../effects/module.f.js'
import { exitStep, mkdir, readdir, writeFiles, writeUtf8File } from '../../effects/node/module.f.js'
import { cmp } from '../../types/string/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { assertNotNullish } from '../../asserts/module.f.js'
import { error, ok, unwrap } from '../../types/result/module.f.js'
import { stringLiteral } from '../../media/rust/module.f.js'
import { constSlice, generatedHeader } from '../../media/rust/item/module.f.js'
import { corpus, fixturesDirectory as corpusFixturesDirectory } from '../corpus/module.f.js'
import { expectation } from '../expected/module.f.js'
import { linked as linkedRuntime, load as loadRuntime } from '../runtime/module.f.js'
import { toRustOver } from '../../compiler/rust/runtime/module.f.js'
import { includedModule } from '../../compiler/rust/module.f.js'

export const fixturesDirectory = corpusFixturesDirectory

/** Where the compiled fixtures go, a `gen.` name `gen:clean` empties. */
export const directory = 'nanvm/harness/gen.fixtures'

/** The module file naming every compiled fixture, which `src/lib.rs` includes by path. */
export const modulesPath = `${directory}/mod.rs`

const extension = '.mjs'

/**
 * The Rust module a fixture file compiles into: the name without its
 * extension, a `-` as `_` since a Rust identifier has no hyphen —
 * `function-scope.mjs` is `function_scope`. One place, for the thirty-odd
 * pairs the `gen` script used to spell by hand.
 *
 * @type {(file: string) => string}
 */
export const rustName = file => file.slice(0, -extension.length).replaceAll('-', '_')

/**
 * The fixtures: every `.mjs` file directly in {@link fixturesDirectory},
 * sorted by the Rust name each compiles into. A helper a fixture imports is
 * one of them — compiling what is in the directory is the simpler rule, and
 * costs one small `.rs`.
 *
 * @type {() => Effect<Readdir, readonly string[], IoChannel>}
 */
export const fixtures = () => mapStep(
    readdir(fixturesDirectory, {}),
    entries => entries
        .flatMap(dirent => {
            const name = assertNotNullish(entry(dirent, 'name'))
            return dirent.isFile && name.endsWith(extension) ? [name] : []
        })
        .toSorted((a, b) => cmp(rustName(a))(rustName(b))))

/**
 * The text of `mod.rs`: one `pub mod` per Rust module name, in the order
 * given, each including its native file under the VM the harness runs
 * (`includedModule`), under the header every generated file carries.
 *
 * @type {(names: readonly string[]) => string}
 */
export const modules = names => [
    generatedHeader('`fjs run ./fjs/nanvm/harness/module.f.js`', 'add or remove a fixture instead'),
    '',
    ...names.flatMap(name => includedModule(name)),
    '',
].join('\n')

/**
 * One row of `CASES`: the fixture's name as a Rust string literal, and the
 * module of that name as code. Or the name itself, refused, when Rust
 * cannot spell it as a string.
 *
 * @type {(name: string) => Result<string, string>}
 */
const caseRow = name => {
    const [kind, quoted] = stringLiteral(name)
    return kind === 'ok'
        ? ok(`crate::Case { name: ${quoted}, module: ${name}::module, json: ${name}::JSON, throws: ${name}::THROWS }`)
        : error(name)
}

/**
 * {@link expectedModules}' text, or the fixture name it cannot spell.
 *
 * @type {(names: readonly string[]) => Result<string, string>}
 */
const expectedText = names => {
    const cases = constSlice('Every corpus fixture with its expectation.', 'CASES', 'crate::Case', names, caseRow)
    return cases[0] === 'ok'
        ? ok([modules(names), cases[1], ''].join('\n'))
        : cases
}

/**
 * The text of `gen.expected/mod.rs`: the `pub mod` of every expectation, as
 * {@link modules} writes them, and `CASES`, one row per expectation, a
 * fixture and what it is expected to be in one module, so one Rust test walks the
 * whole corpus without naming a fixture. The rows are on the VM every
 * `nanvm-harness` test runs at; `crate::Case` is `src/lib.rs`'s. A name Rust
 * cannot spell as a string is thrown.
 *
 * @type {(names: readonly string[]) => string}
 */
export const expectedModules = names => unwrap(expectedText(names))

/**
 * Compiles every fixture into its `.rs`, in order, stopping at the first the
 * compiler refuses, then writes `mod.rs` naming them all. Each write creates
 * the output directory first — after `gen:clean` on a fresh checkout nothing
 * else does — so an empty fixture set still leaves a `mod.rs`.
 *
 * @type {() => Effect<_CompileOp, void, IoChannel>}
 */
export const generateFixtures = () => {
    const listed = history(fixtures())
    const linked = historyStep(listed, () => linkedRuntime())
    const compiled = historyStep(linked, (runtime, names) => {
        const compile = compileFile(noRuntime, true, runtime)
        return forEachStep(
            pureOk(names),
            name => compile(`${fixturesDirectory}/${name}`, `${directory}/${rustName(name)}.native.rs`))
    })
    return step(compiled, ([, , names]) => writeFiles([[modulesPath, modules(names.map(rustName))]]))
}

/** Where the corpus fixtures are with their expectations: one `.rs` each, a `gen.` name `gen:clean` empties. */
export const expectedDirectory = 'nanvm/harness/gen.expected'

/** The module file naming every expectation, which `src/lib.rs` includes by path. */
export const expectedModulesPath = `${expectedDirectory}/mod.rs`

/**
 * Links one fixture, interprets it under the runtime and writes the two as
 * one program, or fails with the reason there is none: a fixture that
 * cannot be linked or loaded, or a graph or value the Rust backend has no
 * spelling for. A fixture whose initialization throws has an expectation
 * too, that it throws.
 *
 * @type {(runtime: HostObject, write: (root: Exp) => Result<string, string>) => (name: string) => Effect<_CompileOp, void, IoChannel>}
 */
const writeExpectation = (runtime, write) => name => {
    const path = `${fixturesDirectory}/${name}`
    // Each outcome is carried as a value: a fixture that fails to link or load still gets its reason written.
    const linked = history(attemptStep(resolve(path)))
    const interpreted = historyStep(linked, () => attemptStep(interpret(pureOk(runtime))(path)))
    return step(interpreted, ([result, linking]) => {
        const [tag, graph] = linking
        const [written, text] = tag === 'ok' ? expectation(name, graph, write)(result) : error(`${name}: ${graph.message}`)
        return written === 'ok'
            ? writeUtf8File(`${expectedDirectory}/${rustName(name)}.native.rs`, text)
            : pureError(ioError({ message: text }))
    })
}

/**
 * Writes the expectation of every corpus fixture (see
 * [`../corpus`](../corpus/module.f.js): the fixtures no exception names), in
 * order, stopping at the first that fails, then `mod.rs` naming them all,
 * or the failure naming a fixture Rust cannot spell, with no `mod.rs`. The
 * directory is created first, so an empty corpus still leaves a `mod.rs`,
 * and the runtime is loaded once, from its source, for every fixture to
 * initialize under.
 *
 * It makes the directory and writes each file itself, where
 * {@link generateFixtures} hands its `mod.rs` to `writeFiles`. An
 * expectation is known only once its fixture is interpreted, so there is no
 * file set to hand over before the writes begin. And the directory is made
 * before the runtime loads, so a run whose runtime fails to load still leaves
 * it, empty, as the proof pins; `writeFiles` would make it only at the first
 * write.
 *
 * @type {() => Effect<_CompileOp, void, IoChannel>}
 */
export const generateExpected = () => {
    const selected = history(mapStep(fixtures(), corpus))
    const directoryReady = historyStep(selected, () => mkdir(expectedDirectory, { recursive: true }))
    const runtimeReady = historyStep(directoryReady, () => loadRuntime())
    const linked = historyStep(runtimeReady, () => linkedRuntime())
    const written = historyStep(linked, (graph, runtime, _, names) =>
        forEachStep(pureOk(names), writeExpectation(runtime, root => toRustOver(graph)(root, true))))
    return step(written, ([, , , , names]) => {
        const text = expectedText(names.map(rustName))
        return text[0] === 'ok'
            ? writeUtf8File(expectedModulesPath, text[1])
            : pureError(ioError({ message: `no Rust string literal for the fixture name ${text[1]}` }))
    })
}

/** The fixtures compiled, then their expectations written. @type {() => Effect<_CompileOp, void, IoChannel>} */
export const generateAll = () => step(generateFixtures(), generateExpected)

/**
 * The program `npm run gen` runs. It takes the options every `NodeProgram` is
 * given and reads none of them: the directories are fixed above, so there is
 * nothing on the command line to vary.
 *
 * @type {NodeProgram}
 */
export const main = _options => exitStep(generateAll())
