/**
 * @import { NodeOp, Program } from '../effects/node/types.ts'
 * @import { Commands } from './types.ts'
 */

import { exitCode, log } from '../effects/node/module.f.js'
import { pureError, pureOk, resultStep } from '../effects/module.f.js'
import { emptyState, nodeProgramOptions, virtual } from '../effects/node/virtual/module.f.js'
import { dispatch, exactArgs, helpReference, isMain } from './module.f.js'
import { assert, assertEq } from '../asserts/module.f.js'

/** @type {Commands<NodeOp>} */
const echoCommands = [
    {
        names: ['echo', 'e'],
        description: 'Print the first argument',
        handler: ({ args: [arg = ''] }) => arg.length === 0 ? pureOk(0) : pureError(arg.length),
    },
]

const run = (/** @type {Commands<NodeOp>} */ commands) => (/** @type {readonly string[]} */ args) =>
    virtual(emptyState)(dispatch(commands)(nodeProgramOptions(args)))

/** Runs `exactArgs('t', n)` around a program that exits with ten plus its argument count. */
const runExact = (/** @type {number} */ n) => (/** @type {readonly string[]} */ args) =>
    virtual(emptyState)(exactArgs('t', n)(({ args }) => pureError(args.length + 10))(nodeProgramOptions(args)))

export const proof = {
    // `exactArgs` runs the program only on exactly `n` arguments; any other
    // count is an error naming the command and the count it expects.
    exactArgs: {
        match: () => {
            const [state, code] = runExact(2)(['a', 'b'])
            assertEq(exitCode(code), 12, ['expected the program to run', code])
            assertEq(state.stderr, '')
        },
        tooFew: () => {
            const [state, code] = runExact(1)([])
            assertEq(exitCode(code), 1, ['expected exit 1', code])
            assertEq(state.stderr, "'t' expects one parameter\n")
        },
        tooMany: () => {
            const [state, code] = runExact(2)(['a', 'b', 'c'])
            assertEq(exitCode(code), 1, ['expected exit 1', code])
            assertEq(state.stderr, "'t' expects two parameters\n")
        },
        none: () => {
            const [state] = runExact(0)(['a'])
            assertEq(state.stderr, "'t' expects no parameters\n")
        },
        digits: () => {
            const [state] = runExact(10)([])
            assertEq(state.stderr, "'t' expects 10 parameters\n")
        },
    },
    helpReference: () => {
        const root = helpReference([])
        const nested = helpReference(['cas'])
        assertEq(root.usage, 'fjs help [command]')
        assertEq(root.examples.join('\n'), 'fjs help\nfjs-preview help cas')
        assert(root.note.includes('program target'))
        assertEq(nested.usage, 'fjs-preview cas help')
        assertEq(nested.examples[0], 'fjs-preview help cas')
        assert(nested.note.includes('subcommands'))
        assertEq(nested.docs, 'fjs/README.md')
    },
    // A `Program` is already what `dispatch` makes, so it runs as itself,
    // arguments untouched — no command name is consumed.
    program: () => {
        /** @type {Program<NodeOp>} */
        const program = ({ args }) => pureError(args.length)
        const [, code] = virtual(emptyState)(dispatch(program)(nodeProgramOptions(['a', 'b', 'c'])))
        assertEq(exitCode(code), 3, ['expected all three arguments', code])
    },
    // `isMain` admits what `dispatch` can run and refuses every other shape at
    // the first field that is wrong.
    isMain: {
        program: () => assert(isMain(() => pureOk(0)), 'a function'),
        table: () => assert(isMain(echoCommands), 'a table'),
        nestedTable: () => assert(isMain([{ names: ['sub'], description: 'Sub', handler: echoCommands }]), 'a nested table'),
        emptyTable: () => assert(isMain([]), 'an empty table'),
        notMain: () => assert(!isMain(1), 'a number'),
        notCommand: () => assert(!isMain([0]), 'an array of numbers'),
        nullCommand: () => assert(!isMain([null]), 'an array of null'),
        noNames: () => assert(!isMain([{ description: 'd', handler: echoCommands }]), 'no names'),
        nonStringName: () => assert(!isMain([{ names: [0], description: 'd', handler: echoCommands }]), 'a number name'),
        noDescription: () => assert(!isMain([{ names: ['a'], handler: echoCommands }]), 'no description'),
        badHandler: () => assert(!isMain([{ names: ['a'], description: 'd', handler: [0] }]), 'a bad nested handler'),
    },
    knownCommand: () => {
        const [, code] = run(echoCommands)(['echo', 'hello'])
        assertEq(exitCode(code), 5, ['expected length 5', code])
    },
    alias: () => {
        const [, code] = run(echoCommands)(['e', 'hi'])
        assertEq(exitCode(code), 2, ['expected length 2', code])
    },
    noArgs: () => {
        const [state, code] = run(echoCommands)([])
        assertEq(exitCode(code), 1, ['expected exit 1', code])
        assert(state.stderr.length !== 0, 'expected error in stderr')
    },
    unknownCommand: () => {
        const [state, code] = run(echoCommands)(['bogus'])
        assertEq(exitCode(code), 1, ['expected exit 1', code])
        assert(state.stderr.length !== 0, 'expected error in stderr')
    },
    help: () => {
        const [state, code] = run(echoCommands)(['help'])
        assertEq(exitCode(code), 0, ['expected exit 0', code])
        assert(state.stdout.includes('echo'), 'expected command name in stdout')
        assert(state.stdout.includes('help'), 'expected help entry in stdout')
    },
    errorIncludesAvailable: () => {
        const [state] = run(echoCommands)(['bogus'])
        assert(state.stderr.includes('echo'), 'expected available commands in error')
    },
    handlerReceivesRemainingArgs: () => {
        // The handler reports what it was given on standard output, where
        // the run's state keeps it.
        /** @type {Commands<NodeOp>} */
        const commands = [{
            names: ['grab'],
            description: 'Capture args',
            handler: (/** @type {{ args: readonly string[] }} */ { args }) =>
                resultStep(log(args.join(',')), () => pureOk(0)),
        }]
        const [state] = run(commands)(['grab', 'a', 'b', 'c'])
        assertEq(state.stdout, 'a,b,c\n', ['unexpected args', state.stdout])
    },
    nestedCommands: () => {
        /** @type {Commands<NodeOp>} */
        const inner = [{
            names: ['ping'],
            description: 'Inner ping',
            handler: () => pureError(42),
        }]
        /** @type {Commands<NodeOp>} */
        const outer = [{
            names: ['sub'],
            description: 'Subcommand group',
            handler: inner,
        }]
        const [, code] = run(outer)(['sub', 'ping'])
        assertEq(exitCode(code), 42, ['expected 42', code])
    },
    nestedHelp: () => {
        /** @type {Commands<NodeOp>} */
        const inner = [{
            names: ['ping'],
            description: 'Inner ping',
            handler: () => pureOk(0),
        }]
        /** @type {Commands<NodeOp>} */
        const outer = [{
            names: ['sub'],
            description: 'Subcommand group',
            handler: inner,
        }]
        const [state, code] = run(outer)(['sub', 'help'])
        assertEq(exitCode(code), 0, ['expected exit 0', code])
        assert(state.stdout.includes('ping'), 'expected inner command in help')
    },
    prototypeNameIsUnknownCommand: () => {
        const [state, code] = run(echoCommands)(['toString'])
        assertEq(exitCode(code), 1, ['expected exit 1 for prototype-name command', code])
        assert(state.stderr.includes('unknown command'), 'expected unknown-command error in stderr')
    },
    helpPrototypeSafe: () => {
        const [state, code] = run(echoCommands)(['help', 'toString'])
        assertEq(exitCode(code), 0, ['expected exit 0, not a throw', code])
        assert(state.stdout.includes('echo'), 'expected top-level help for unknown target')
    },
    helpWithTarget: () => {
        /** @type {Commands<NodeOp>} */
        const inner = [{
            names: ['ping'],
            description: 'Inner ping',
            handler: () => pureOk(0),
        }]
        /** @type {Commands<NodeOp>} */
        const outer = [{
            names: ['sub'],
            description: 'Subcommand group',
            handler: inner,
        }]
        const [state, code] = run(outer)(['help', 'sub'])
        assertEq(exitCode(code), 0, ['expected exit 0', code])
        assert(state.stdout.includes('ping'), 'expected inner command in help')
        assert(!(state.stdout.includes('Subcommand group')), 'expected inner help, not outer')
    },
}
