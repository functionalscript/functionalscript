/**
 * The proofs of the `test` and `run` commands, over a file system in memory
 * and a `spawn` that writes what it is asked for on `stdout`; the
 * [host proof](./proof.mjs) runs what they build.
 *
 * @import { Child, ExitStatus, NodeOp } from '../../../effects/node/types.ts'
 * @import { Dir, State } from '../../../effects/node/virtual/types.ts'
 * @import { PartialMemOperationMap } from '../../../effects/mock/types.ts'
 */

import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../../asserts/module.f.js'
import { partialRun } from '../../../effects/mock/module.f.js'
import { exitCode, nodeCommands } from '../../../effects/node/module.f.js'
import { emptyState, nodeProgramOptions, virtualOperationMap } from '../../../effects/node/virtual/module.f.js'
import { utf8 } from '../../../text/module.f.js'
import { utf8ToString } from '../../../text/utf8/module.f.js'
import { asNominal } from '../../../types/nominal/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { main } from '../main.f.js'

/** The modules of the package that the commands import, as short ones. @type {Dir} */
const fjs = {
    emergent_testing: { 'module.f.js': [utf8('export const testModules = modules => options => [modules, options]\n')] },
    cli: { 'module.f.js': [utf8('export const dispatch = main => main\nexport const isMain = value => typeof value === "function"\n')] },
    effects: { node: { 'module.f.js': [utf8('export const errorExit = text => text\n')] } },
}

/** What a run wrote on `stdout`, line by line. @type {(state: State) => readonly string[]} */
const linesOf = ({ stdout }) => stdout.split('\n').slice(0, -1)

/** @type {Child} */
const child = asNominal('child')

/**
 * The run of `fjs-ir` with `args` over `files`, where each child ends as the
 * next of `outcomes` says: the state, a line for each child, and the exit code.
 *
 * @type {(args: readonly string[], files: Dir, outcomes?: readonly ExitStatus[], env?: Readonly<Record<string, string>>, packageRoot?: string) => readonly [State, readonly string[], number]}
 */
const ran = (args, files, outcomes = [['exited', 0], ['exited', 0]], env = {}, packageRoot = './') => {
    /** @type {PartialMemOperationMap<NodeOp, State>} */
    const operations = {
        ...virtualOperationMap,
        availableParallelism: () => state => [state, ok(3)],
        spawn: (command, more, options) => state => {
            assertEq(options.stdio, 'inherit')
            return [{ ...state, stdout: `${state.stdout}${[command, ...more].join(' ')}\n` }, ok(child)]
        },
        childWait: () => state => [state, ok(assertNotNullish(outcomes[Number(linesOf(state).length - 1)]))],
    }
    const [state, r] = partialRun(nodeCommands)(operations)({ ...emptyState, root: { fjs, ...files } })(main({ ...nodeProgramOptions(args), env, packageRoot }))
    return [state, linesOf(state), exitCode(r)]
}

/** The text of a file in the directory that a command built. @type {(state: State, command: string) => string} */
const entryOf = ({ root }, command) => {
    /** @type {Dir[string]} */
    let at = root
    for (const name of ['.fjs-ir', command, 'entry.f.js']) {
        assert(typeof at === 'object' && !(at instanceof Array), name)
        at = entry(at, name)
    }
    assert(at instanceof Array)
    return at.map(utf8ToString).join('')
}

/** @type {(command: string, cc?: string) => string} */
const make = (command, cc = 'CC=$(if $(shell command -v clang 2>/dev/null),clang,cc) ') =>
    `make -s -C .fjs-ir/${command} -j3 ${cc}LTO= IMAGE= CFLAGS=$(if $(CLANG),-O2,-O1)`

/** @type {(command: string, packageRoot?: string) => string} */
const program = (command, packageRoot = './') => `env FJS_PACKAGE_ROOT=${packageRoot} .fjs-ir/${command}/program`

/** @type {Dir} */
const proofs = {
    'b.f.js': [utf8('export const proof = () => 1\n')],
    'a b.f.js': [utf8('const x = 1\nexport const other = x\nexport const proof = { x }\n')],
    'module.f.js': [utf8('export const other = 1\n')],
    'default.f.js': [utf8('export default 1\n')],
    'x.js': [utf8('not a module of ours')],
}

export const proof = {
    // The modules that export a proof, in the order of their paths; those that export none are not in the program.
    test: () => {
        const [state, spawned, code] = ran(['test'], { fjs, dir: proofs })
        assertEq(code, 0, state.stderr)
        assertStructurallySame(spawned, [make('test'), program('test')])
        assertEq(entryOf(state, 'test'), [
            'import { testModules } from "../.././fjs/emergent_testing/module.f.js"',
            'import { proof as p0 } from "../.././dir/a%20b.f.js"',
            'import { proof as p1 } from "../.././dir/b.f.js"',
            'export const main = options => testModules([["./dir/a b.f.js", p0], ["./dir/b.f.js", p1]])(options)',
            '',
        ].join('\n'))
    },
    // The compiler that the environment names is left to `make`, which reads it there.
    compiler: () => {
        const [state, spawned] = ran(['test'], { fjs, dir: proofs }, undefined, { CC: 'gcc' })
        assertEq(spawned[0], make('test', ''), state.stderr)
    },
    none: () => {
        const [state, spawned, code] = ran(['test'], {})
        assertEq(code, 1)
        assertEq(spawned.length, 0)
        assertEq(state.stderr, 'no module here exports a proof\n')
    },
    // A module that the compiler refuses ends the command, which says where.
    refused: () => {
        const [state, spawned, code] = ran(['test'], { 'a.f.js': [utf8('export const\n')] })
        assertEq(code, 1)
        assertEq(spawned.length, 0)
        assert(state.stderr.startsWith('./a.f.js:') && state.stderr.includes(' - error: '), state.stderr)
    },
    // A module that throws as it is loaded is a failed proof on Node, so a run without it must not pass.
    throws: () => {
        const [state, spawned, code] = ran(['test'], { fjs, dir: { ...proofs, 'throws.f.js': [utf8("export const proof = 1\nthrow 'x'\n")] } })
        assertEq(code, 1)
        assertEq(spawned.length, 0)
        assertEq(state.stderr, './dir/throws.f.js - error: the module throws as it is loaded\n')
    },
    // `npm run` tells where it was started, which the names of the modules are from.
    initCwd: () => {
        const [state, , code] = ran(['test'], { dir: proofs }, undefined, { INIT_CWD: 'dir' }, '.')
        assertEq(code, 0, state.stderr)
        const text = entryOf(state, 'test')
        assert(text.includes('[["./a b.f.js", p0], ["./b.f.js", p1]]'), text)
        assert(text.includes('from "../../dir/b.f.js"'), text)
    },
    // A path from the root stays one, and a name that no file has is refused where it is imported.
    paths: () => {
        const [rooted] = ran(['run', '/a/b c.f.js'], {})
        assert(entryOf(rooted, 'run').includes('from "/a/b%20c.f.js"'))
        const [none, spawned, code] = ran(['run', '\ud800.f.js'], {})
        assertEq(code, 1)
        assertEq(spawned.length, 0)
        assert(none.stderr.includes(' - error: '), none.stderr)
    },
    run: () => {
        const files = /** @type {const} */ ({ 'a.f.js': [utf8('export const main = x => x\n')] })
        const [state, spawned, code] = ran(['run', './a.f.js', 'x', '--y'], files, [['exited', 0], ['exited', 7]])
        // the exit code is the program's
        assertEq(code, 7, state.stderr)
        assertStructurallySame(spawned, [make('run'), `${program('run')} x --y`])
        assert(entryOf(state, 'run').includes('import { main as program } from "../.././a.f.js"'))
        const [usage, , usageCode] = ran(['run'], {})
        assertEq(usageCode, 1)
        assertEq(usage.stderr, 'usage: fjs-ir run <module> [args...]\n')
        const [killed, , killedCode] = ran(['run', './a.f.js'], files, [['exited', 0], ['signaled', 'SIGKILL']])
        assertEq(killedCode, 1)
        assert(killed.stderr.endsWith('env: ended by SIGKILL\n'), killed.stderr)
        const [broken, tried, brokenCode] = ran(['run', './a.f.js'], files, [['exited', 2]])
        assertEq(brokenCode, 1)
        assertEq(tried.length, 1)
        assert(broken.stderr.endsWith('make: exit code 2\n'), broken.stderr)
    },
}
