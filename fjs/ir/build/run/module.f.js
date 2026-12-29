/**
 * The `test` and `run` commands of the IR's CLI: a program that no build has
 * in it, built through C and run at once, with no JavaScript engine.
 *
 * `fjs t` and `fjs r` import the modules that they are asked for. A native
 * program cannot, so each command here writes a module that imports them,
 * builds it as [`build`](../module.f.js) does, compiles the C by `make`, and
 * runs what that makes, whose exit code is the command's.
 *
 * What is built stays in the working directory, in {@link directory}, which
 * the next run of the command writes over.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../../../effects/types.ts'
 * @import { ChildWait, NodeOp, NodeProgram, ReadWhole, Spawn } from '../../../effects/node/types.ts'
 * @import { DocumentedCommands } from '../../../cli/types.ts'
 * @import { ParseError } from '../../../compiler/parser/types.ts'
 */

import { errorLocation } from '../../../compiler/parser/module.f.js'
import { parse, readSource } from '../../../compiler/source/module.f.js'
import { allFiles, isAuthored, sourceRoot } from '../../../dev/module.f.js'
import { catchStep, ioError, mapStep, pureError, pureOk, resultStep, step } from '../../../effects/module.f.js'
import { allOk, availableParallelism, childWait, errorExit, errorMessage, mkdir, spawn, writeUtf8File } from '../../../effects/node/module.f.js'
import { stringLiteral } from '../../../js/string_escape/module.f.js'
import { join, relativize } from '../../../path/module.f.js'
import { percentEncodeComponent } from '../../../text/percent/module.f.js'
import { cmp } from '../../../types/string/module.f.js'
import { defaults, written } from '../module.f.js'

/** Where the commands build: the directory of each is in it. Its name starts with a dot, so no walk over sources enters it. */
const directory = /** @type {const} */ ('.fjs-ir')

/** @type {(message: string) => Effect<never, never, IoChannel>} */
const refused = message => pureError(ioError({ message }))

/** The specifier that a module two directories below the working one imports the file `path` by. @type {(path: string) => string} */
const specifier = path => {
    // a lone surrogate names no file, and stays for the build to refuse
    const encoded = path.split('/').map(s => percentEncodeComponent(s) ?? s).join('/')
    return stringLiteral(path.startsWith('/') ? encoded : `../../${encoded}`)
}

/** Runs `command` to its end, on this process's terminal: its exit code, or that a signal ended it. @type {(command: string, args: readonly string[]) => Effect<Spawn | ChildWait, number, IoChannel>} */
const ended = (command, args) => {
    const started = spawn(command, args, { stdio: 'inherit' })
    const status = step(started, childWait)
    return step(status, s => s[0] === 'exited' ? pureOk(s[1]) : refused(`${command}: ended by ${s[1]}`))
}

/**
 * What `make` is told of the compiler, for a program that runs once: no LTO,
 * which takes longer than most such runs, no image of its constants, which
 * speeds up only the starts after the first, and the most optimization that
 * adds little to the compiling, `-O2` of clang and `-O1` of another. `CC` in the
 * environment picks the compiler, else it is clang where there is one, and
 * else `cc`. `make` reads the `$(...)`, and its file sets `CLANG`.
 *
 * @type {(env: Parameters<NodeProgram>[0]['env']) => readonly string[]}
 */
const compiler = ({ CC }) => [
    ...(CC === undefined ? ['CC=$(if $(shell command -v clang 2>/dev/null),clang,cc)'] : []),
    'LTO=',
    'IMAGE=',
    'CFLAGS=$(if $(CLANG),-O2,-O1)',
]

/**
 * Builds the module `text` in the directory of `name` and runs it with
 * `args`: the exit code of the program.
 *
 * @type {(name: string, text: string, options: Parameters<NodeProgram>[0], args: readonly string[]) => Effect<NodeOp, number, IoChannel>}
 */
const executed = (name, text, { packageRoot, env }, args) => {
    const output = `${directory}/${name}`, input = `${output}/entry.f.js`
    const made = step(mkdir(output, { recursive: true }), () => writeUtf8File(input, text))
    const c = step(made, () => written({ ...defaults, input, output }))
    const jobs = step(c, () => availableParallelism())
    const compiled = step(jobs, n => ended('make', ['-s', '-C', output, `-j${n}`, ...compiler(env)]))
    return step(compiled, code => code !== 0 ? refused(`make: exit code ${code}`)
        // the program's package root is this command's, not the working directory
        : ended('env', [`FJS_PACKAGE_ROOT=${packageRoot}`, `${output}/program`, ...args]))
}

/** A command's exit code, or 1 with what stopped it on `stderr`. @type {(e: Effect<NodeOp, number, IoChannel>) => ReturnType<NodeProgram>} */
const finished = e => resultStep(e, r =>
    r[0] === 'error' ? errorExit(errorMessage(r[1])) : r[1] === 0 ? pureOk(0) : pureError(r[1]))

/** The path of a module of this package. @type {(packageRoot: string, path: string) => string} */
const own = (packageRoot, path) => join(packageRoot.endsWith('/') ? packageRoot.slice(0, -1) : packageRoot, path)

// ── test ──────────────────────────────────────────────────────────────────────

/** Whether the module at `path` exports `proof`, or `null` for one that ends in a `throw`: it exports nothing, and fails as it is loaded. @type {(path: string) => Effect<ReadWhole, boolean | null, ParseError>} */
const hasProof = path => step(readSource(path), text => {
    const [tag, module] = parse(path)(text)
    if (tag === 'error') { return pureError(module) }
    const { exit } = module.body
    // a module ends by its exports or by a `throw`
    if (exit[0] !== 'yield') { return pureOk(null) }
    const value = exit[1]
    return pureOk(value instanceof Array && value[0] === 'object' && value[1].some(p => p[0] === ':' && p[1] === 'proof'))
})

/**
 * The path `path` in an array, or none where its module exports no `proof`.
 * A module that ends in a `throw` is refused: `fjs t` reports it as a failed
 * proof, and a run without it would pass.
 *
 * @type {(path: string) => Effect<ReadWhole, readonly string[], IoChannel>}
 */
const proofAt = path => {
    const found = catchStep(hasProof(path), e => refused(`${errorLocation(path)(e)} - error: ${e.message}`))
    return step(found, has => has === null ? refused(`${path} - error: the module throws as it is loaded`) : pureOk(has ? [path] : []))
}

/** The module of a program that runs the proofs of the modules `paths`, each by its name. @type {(packageRoot: string, paths: readonly (readonly [string, string])[]) => string} */
const testEntry = (packageRoot, paths) => [
    `import { testModules } from ${specifier(own(packageRoot, 'fjs/emergent_testing/module.f.js'))}`,
    ...paths.map(([, path], k) => `import { proof as p${k} } from ${specifier(path)}`),
    `export const main = options => testModules([${paths.map(([name], k) => `[${stringLiteral(name)}, p${k}]`).join(', ')}])(options)`,
    '',
].join('\n')

/** Runs the proofs of the authored modules under the working directory. @type {NodeProgram} */
export const test = options => {
    const root = sourceRoot(options.env)
    const files = mapStep(allFiles(root, isAuthored), paths => paths.toSorted((a, b) => cmp(a)(b)))
    const proofs = step(files, paths => mapStep(allOk(...paths.map(proofAt)), found => found.flat()))
    return finished(step(proofs, paths => paths.length === 0 ? refused('no module here exports a proof')
        : executed('test', testEntry(options.packageRoot, paths.map(path => [root === '.' ? path : relativize(root, path), path])), options, [])))
}

// ── run ───────────────────────────────────────────────────────────────────────

/** The module of a program that runs the `main` of the module at `path`, as `fjs r` does. @type {(packageRoot: string, path: string) => string} */
const runEntry = (packageRoot, path) => [
    `import { dispatch, isMain } from ${specifier(own(packageRoot, 'fjs/cli/module.f.js'))}`,
    `import { errorExit } from ${specifier(own(packageRoot, 'fjs/effects/node/module.f.js'))}`,
    `import { main as program } from ${specifier(path)}`,
    `export const main = options => isMain(program) ? dispatch(program)(options) : errorExit(${stringLiteral(`${path}: not a program — no exported \`main\` function or command table`)})`,
    '',
].join('\n')

/** Runs the program that a module exports as `main`, with the arguments after it. @type {NodeProgram} */
export const run = options => {
    const [path, ...args] = options.args
    return path === undefined ? errorExit('usage: fjs-ir run <module> [args...]')
        : finished(executed('run', runEntry(options.packageRoot, path), options, args))
}

/** @type {DocumentedCommands<NodeOp>} */
export const commands = [
    {
        names: ['test', 't'],
        description: 'Run the proofs under the working directory as a native program',
        usage: 'fjs-ir test',
        examples: ['fjs-ir test'],
        note: 'Takes make and a C compiler: CC in the environment, or clang, or cc. The program is built in .fjs-ir/test.',
        docs: 'fjs/ir/README.md',
        handler: test,
    },
    {
        names: ['run', 'r'],
        description: 'Run the `main` program or command table a FunctionalScript module exports, as a native program',
        usage: 'fjs-ir run <module> [args...]',
        examples: ['fjs-ir run ./fjs/website/module.f.js'],
        note: 'Takes make and a C compiler: CC in the environment, or clang, or cc. The program is built in .fjs-ir/run.',
        docs: 'fjs/ir/README.md',
        handler: run,
    },
]
