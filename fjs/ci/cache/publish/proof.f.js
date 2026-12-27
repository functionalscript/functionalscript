/**
 * @import { IoResult } from '../../../effects/types.ts'
 * @import { Child, ExitStatus, NodeOp } from '../../../effects/node/types.ts'
 * @import { PartialMemOperationMap } from '../../../effects/mock/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 */

import { assertEq, assertNotNullish, assertStructurallySame } from '../../../asserts/module.f.js'
import { ioError } from '../../../effects/module.f.js'
import { partialRun } from '../../../effects/mock/module.f.js'
import { exitCode, exitStep, nodeCommands } from '../../../effects/node/module.f.js'
import { defaultNodeProgramOptions } from '../../../effects/node/virtual/module.f.js'
import { asNominal } from '../../../types/nominal/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { main, publishFrom } from './module.f.js'
import { generate } from '../../../types/array/module.f.js'

/** @type {Child} */
const child = asNominal('git')
/** @type {IoResult<ExitStatus>} */
const done = ok(['exited', 0])
/** @type {IoResult<ExitStatus>} */
const rejected = ok(['exited', 1])
/** @type {IoResult<ExitStatus>} */
const invalid = ok(['exited', 128])
/** A local branch and baseline whose committed trees differ. @type {readonly IoResult<ExitStatus>[]} */
const different = [done, done, rejected]
/** @type {readonly (readonly string[])[]} */
const comparison = [
    ['show-ref', '--verify', '--quiet', 'refs/heads/build-cache'],
    ['show-ref', '--verify', '--quiet', 'refs/remotes/origin/build-cache'],
    ['diff', '--quiet', 'refs/remotes/origin/build-cache', 'refs/heads/build-cache', '--'],
]

/**
 * Script child outcomes while retaining an immutable transcript of Git argv.
 * @type {(outcomes: readonly IoResult<ExitStatus>[], failSpawn?: boolean, root?: string) => readonly [readonly (readonly string[])[], Result<0, number>]}
 */
const execute = (outcomes, failSpawn = false, root = undefined) => {
    /** @type {PartialMemOperationMap<NodeOp, readonly (readonly string[])[]>} */
    const operations = {
        spawn: (command, args, options) => calls => {
            assertEq(command, 'git')
            assertEq(options.stdio, 'inherit')
            return [[...calls, args], failSpawn ? error(ioError({ message: 'git unavailable' })) : ok(child)]
        },
        execFile: (command, args) => calls => {
            assertEq(command, 'git')
            const outcome = assertNotNullish(outcomes[Number(calls.length)])
            return [[...calls, args], outcome[0] === 'ok' && outcome[1][0] === 'exited' && outcome[1][1] === 0
                ? ok({ stdout: 'abc\n', stderr: '' })
                : error(ioError({ message: 'plumbing failed' }))]
        },
        childWait: () => calls => [calls, assertNotNullish(outcomes[Number(calls.length - 1)])],
        write: () => calls => [calls, ok(undefined)],
    }
    return partialRun(nodeCommands)(operations)([])(root === undefined ? main(defaultNodeProgramOptions) : exitStep(publishFrom(root)))
}

const localRef = /** @type {const} */ ('refs/heads/build-cache')
const remoteRef = /** @type {const} */ ('refs/remotes/origin/build-cache')
/** @type {readonly string[]} */
const push = ['push', 'origin', 'build-cache']
/** @type {(tree?: string, remote?: boolean) => readonly (readonly string[])[]} */
const squash = (tree = 'abc', remote = true) => [
    comparison[1],
    ['commit-tree', tree, ...(remote ? ['-p', remoteRef] : []), '-m', 'ci: publish cache additions'],
    ['update-ref', localRef, 'abc'],
]
const committedTree = /** @type {const} */ ('refs/heads/build-cache^{tree}')
/** @type {readonly (readonly string[])[]} */
const reconcile = [
    ['fetch', 'origin', 'build-cache:refs/remotes/origin/build-cache'],
    ['merge-tree', '--write-tree', '--no-messages', '--allow-unrelated-histories', localRef, remoteRef],
    ['diff', '--quiet', remoteRef, 'abc', '--'],
]
/** The comparison and the first squash. @type {readonly IoResult<ExitStatus>[]} */
const prepared = [...different, done, done, done]
/** A reconciliation that finds new entries, up to its push. @type {readonly IoResult<ExitStatus>[]} */
const retry = [done, done, rejected, done, done, done]

export const proof = /** @type {const} */ ({
    explicitCheckout: () => {
        const [calls, result] = execute([...different, done], false, '/checkout')
        assertEq(exitCode(result), 0)
        assertStructurallySame(calls, [...comparison, push].map(args => ['-C', '/checkout', ...args]))
    },
    explicitCheckoutRace: () => {
        const [calls, result] = execute([...different, rejected, ...retry, done], false, '/checkout')
        assertEq(exitCode(result), 0)
        assertStructurallySame(calls, [
            ...comparison, push, ...reconcile, ...squash(), push,
        ].map(args => ['-C', '/checkout', ...args]))
    },
    uncontended: () => {
        const [calls, result] = execute([...prepared, done])
        assertEq(exitCode(result), 0)
        assertStructurallySame(calls, [...comparison, ...squash(committedTree), push])
    },
    unchanged: () => {
        const [calls, result] = execute([done, done, done])
        assertEq(exitCode(result), 0)
        assertStructurallySame(calls, comparison)
    },
    noLocalCache: () => {
        const [calls, result] = execute([rejected])
        assertEq(exitCode(result), 0)
        assertStructurallySame(calls, [comparison[0]])
    },
    firstPublication: () => {
        const [calls, result] = execute([done, rejected, rejected, done, done, done])
        assertEq(exitCode(result), 0)
        assertStructurallySame(calls, [...comparison.slice(0, 2), ...squash(committedTree, false), push])
    },
    repeatedRaces: () => {
        const [calls, result] = execute([...prepared, rejected, ...retry, rejected, ...retry, done])
        assertEq(exitCode(result), 0)
        assertStructurallySame(calls, [
            ...comparison, ...squash(committedTree), push,
            ...reconcile, ...squash(), push,
            ...reconcile, ...squash(), push,
        ])
    },
    alreadyPublished: () => {
        const [calls, result] = execute([...prepared, rejected, done, done, done])
        assertEq(exitCode(result), 0)
        assertStructurallySame(calls, [...comparison, ...squash(committedTree), push, ...reconcile])
    },
    bounded: () => {
        const [calls, result] = execute([...prepared, rejected, ...generate(9, () => [...retry, rejected]).flat()])
        assertEq(exitCode(result), 1)
        assertEq(calls.filter(args => args[0] === 'push').length, 10)
        assertEq(calls.filter(args => args[0] === 'fetch').length, 9)
    },
    preparationFailures: () => {
        for (const index of [0, 1, 2]) {
            const [calls, result] = execute([...different, ...generate(index, () => done), invalid])
            assertEq(exitCode(result), 1)
            assertEq(calls.length, 4 + index)
            assertEq(calls.filter(args => args[0] === 'push').length, 0)
        }
    },
    reconciliationFailures: () => {
        for (const index of [0, 1, 2, 3, 4, 5]) {
            const [calls, result] = execute([...prepared, rejected, ...retry.slice(0, index), invalid])
            assertEq(exitCode(result), 1)
            assertEq(calls.length, 8 + index)
            assertEq(calls.filter(args => args[0] === 'push').length, 1)
        }
    },
    cannotStart: () => {
        const [calls, result] = execute([], true)
        assertEq(exitCode(result), 1)
        assertEq(calls.length, 1)
    },
    cannotWait: () => {
        const [calls, result] = execute([error(ioError({ message: 'cannot wait' }))])
        assertEq(exitCode(result), 1)
        assertEq(calls.length, 1)
    },
    signaled: () => {
        const [calls, result] = execute([ok(['signaled', 'SIGTERM'])])
        assertEq(exitCode(result), 1)
        assertEq(calls.length, 1)
    },
    comparisonFailures: () => {
        for (const outcomes of [[invalid], [done, invalid], [done, done, invalid]]) {
            const [calls, result] = execute(outcomes)
            assertEq(exitCode(result), 1)
            assertEq(calls.filter(args => args[0] === 'push').length, 0)
        }
    },
})
