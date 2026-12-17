/**
 * @import { NodeOp, NodeProgram } from './effects/node/types.ts'
 * @import { Commands } from './cli/types.ts'
 * @import { Dir } from './effects/node/virtual/types.ts'
 */

import { exitCode, nodeCommands, readUtf8File } from './effects/node/module.f.js'
import { assert, assertEq, assertStructurallySame } from './asserts/module.f.js'
import { pureError, pureOk } from './effects/module.f.js'
import { partialRun } from './effects/mock/module.f.js'
import { emptyState, nodeProgramOptions, virtualAt, virtualOperationMap } from './effects/node/virtual/module.f.js'
import { main } from './module.f.js'
import { main as stableMain } from './stable.f.js'
import { vec8 } from './types/bit_vec/module.f.js'
import { utf8 } from './text/module.f.js'

const run = (/** @type {Dir} */ root) => (/** @type {readonly string[]} */ args) =>
    virtualAt(root)(main(nodeProgramOptions(args)))

// A program whose exit code is its argument count — non-zero, so it leaves
// through the error branch like any other failing program.
/** @type {NodeProgram} */
const appMain = ({ args }) => args.length === 0 ? pureOk(0) : pureError(args.length)

export const proof = {
    help: () => {
        const writeOnly = partialRun(nodeCommands)({ write: virtualOperationMap.write })
        const [state, code] = writeOnly(emptyState)(main(nodeProgramOptions(['help'])))
        assertEq(exitCode(code), 0)
        assert(state.stdout.includes('compile'), 'expected command list in stdout')
    },
    stableCommandList: () => {
        const [state, code] = virtualAt({})(stableMain(nodeProgramOptions(['help'])))
        assertEq(exitCode(code), 0)
        assertStructurallySame(state.stdout.trim().split('\n').slice(1).map(line => line.trim().split('  ')[0]), ['compile, c', 'help, h, ?'])
        const [, rejected] = virtualAt({})(stableMain(nodeProgramOptions(['t'])))
        assertEq(exitCode(rejected), 1)
    },
    ciGenerator: () => {
        const [, code] = run({})(['ci'])
        assertEq(exitCode(code), 0)
    },
    ciCacheArguments: () => {
        const [lookupState, lookupCode] = run({})(['ci', 'lookup', 'extra'])
        assertEq(exitCode(lookupCode), 1)
        assert(lookupState.stderr.includes("'ci lookup' expects no parameters"), lookupState.stderr)
        const [initState, initCode] = run({})(['ci', 'init', 'extra'])
        assertEq(exitCode(initCode), 1)
        assert(initState.stderr.includes("'ci init' expects no parameters"), initState.stderr)
        const [reportState, reportCode] = run({})(['ci', 'report'])
        assertEq(exitCode(reportCode), 1)
        assert(reportState.stderr.includes("'ci report' expects one parameter"), reportState.stderr)
        const [publishState, publishCode] = run({})(['ci', 'publish', 'extra'])
        assertEq(exitCode(publishCode), 1)
        assert(publishState.stderr.includes("'ci publish' expects no parameters"), publishState.stderr)
    },
    compileAloneChecks: () => {
        // `fjs compile` with no arguments is the `.f.js` check, and an empty
        // tree passes it, saying how many files it saw.
        const [state, code] = run({})(['compile'])
        assertEq(exitCode(code), 0, state.stderr)
        assertEq(state.stdout.trim(), '.f.js: 0 checked')
    },
    compileRequiresOutput: () => {
        const [state, code] = run({})(['compile', 'input.f.js'])
        assertEq(exitCode(code), 1)
        assert(state.stderr.includes('Requires 2 arguments'), state.stderr)
    },
    compileReadsOnlyProgramSources: () => {
        /** @type {Dir} */
        const root = {
            'input.f.js': [utf8("import { values } from './numbers.f.js'; export default values.reduce((a, b) => a + b, 0);")],
            'numbers.f.js': [utf8('export const values = [19, 23];')],
        }
        const runProgram = partialRun(nodeCommands)({
            ...virtualOperationMap,
            readWhole: path => {
                assert(path === 'input.f.js' || path === 'numbers.f.js', path)
                return virtualOperationMap.readWhole(path)
            },
        })
        const [state, code] = runProgram({ ...emptyState, root })(main(nodeProgramOptions(['compile', 'input.f.js', 'output.f.js'])))
        assertEq(exitCode(code), 0, state.stderr)
        const [, output] = virtualAt(state.root)(readUtf8File('output.f.js'))
        assertStructurallySame(output, ['ok', 'export default 42;'])
    },
    deps: () => {
        const [state, code] = run({ 'module.f.mjs': [utf8('export default missing;')] })(['deps'])
        assertEq(exitCode(code), 0, state.stderr)
        assertEq(state.stdout, 'AST: 1 parsed, 0 failed, 1 total\n')
        const [usage, invalid] = run({})(['deps', 'file.f.js'])
        assertEq(exitCode(invalid), 1)
        assertEq(usage.stderr, 'Usage: fjs-preview deps\n')
    },
    runModule: () => {
        /** @type {Dir} */
        const root = { 'app.f.ts': () => ({ main: appMain }) }
        const [, code] = run(root)(['run', 'app.f.ts', 'x', 'y'])
        // `run` strips the command and file name, so `main` sees two arguments
        assertEq(exitCode(code), 2)
    },
    // A module may export its command table as `main`: `run` dispatches it,
    // so the first argument after the file names the command.
    runCommands: () => {
        /** @type {Commands<NodeOp>} */
        const main = [{ names: ['app'], description: 'The app', handler: appMain }]
        /** @type {Dir} */
        const root = { 'app.f.ts': () => ({ main }) }
        const [, code] = run(root)(['run', 'app.f.ts', 'app', 'x', 'y', 'z'])
        assertEq(exitCode(code), 3)
    },
    mcp: () => {
        // stdin is empty in the virtual environment, so the server sees EOF
        // immediately and shuts down cleanly, exercising the `mcp` handler.
        // The store is empty too, so `casMcpServer`'s Evo cache scan
        // (`initEvo`) also runs and finds nothing.
        const [, code] = run({})(['mcp'])
        assertEq(exitCode(code), 0)
    },
    mcpCorruptStore: () => {
        // The headline new error path, end to end: `.cas` exists but is a
        // file, so `initEvo`'s scan cannot list it. The server never starts,
        // and the failure travels out of the bootstrap to the command's
        // `exitStep` — a message on stderr and exit 1, where it used to be a
        // panic from inside `buildCache`.
        const [state, code] = run({ '.cas': [vec8(0x2An)] })(['mcp'])
        assertEq(exitCode(code), 1)
        assert(state.stderr !== '', ['expected the storage error on stderr', state.stderr])
    },
    // A file that will not import is the user's command line, not a defect:
    // it is reported with the name they typed and exits 1, where it used to
    // panic out of the effect runner.
    runImportError: () => {
        const [state, code] = run({})(['run', 'missing.f.ts'])
        assertEq(exitCode(code), 1)
        assert(state.stderr.startsWith('missing.f.ts: '), state.stderr)
    },
    // The file imports but is not a program. Same answer, different reason —
    // and the reason is the half of it worth saying.
    runNotANodeProgram: () => {
        /** @type {Dir} */
        const root = { 'app.f.ts': () => ({ notMain: 1 }) }
        const [state, code] = run(root)(['run', 'app.f.ts'])
        assertEq(exitCode(code), 1)
        assert(state.stderr.includes('not a program'), state.stderr)
    },
    // An array is a command table only in shape; any other array is refused
    // like a missing `main`, not dispatched into a crash.
    runMalformedTable: () => {
        /** @type {Dir} */
        const root = { 'app.f.ts': () => ({ main: [0] }) }
        const [state, code] = run(root)(['run', 'app.f.ts'])
        assertEq(exitCode(code), 1)
        assert(state.stderr.includes('not a program'), state.stderr)
    },
}
