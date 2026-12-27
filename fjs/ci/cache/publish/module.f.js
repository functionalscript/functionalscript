/**
 * Publishes cache additions despite concurrent CI writers. Git merges the
 * immutable CAS paths as trees in the object database, so no entry of the cache
 * is checked out and the source checkout keeps its branch and index.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../../../effects/types.ts'
 * @import { ExecFile, NodeProgram, Subprocess } from '../../../effects/node/types.ts'
 */

import { attemptStep, history, historyStep, mapStep, pureError, pureOk, refuse, step } from '../../../effects/module.f.js'
import { childWait, execFile, exitStep, spawn } from '../../../effects/node/module.f.js'

const localRef = /** @type {const} */ ('refs/heads/build-cache')
const remoteRef = /** @type {const} */ ('refs/remotes/origin/build-cache')

const pushAttempts = /** @type {const} */ (10)

/**
 * One publication policy over a checkout. Existing CI squashes before its first
 * push; a local coverage cache pushes its unpublished commits first, so a newer
 * fetched baseline cannot turn a stale local tree into a destructive update.
 * @type {(root: string, squashFirst: boolean) => Effect<Subprocess | ExecFile, 0, IoChannel>}
 */
const publish = (root, squashFirst) => {
    /** Git runs without a shell, on the job's terminal. @type {(args: readonly string[]) => Effect<Subprocess, number, IoChannel>} */
    const gitStatus = args => {
        const started = spawn('git', root === '.' ? args : ['-C', root, ...args], { stdio: 'inherit' })
        const ended = step(started, childWait)
        return step(ended, status => status[0] === 'exited'
            ? pureOk(status[1])
            : refuse('ERR_CI_PUBLISH')(`git ${args.join(' ')}: ${status[0]} ${status[1]}`))
    }

    /** A Git command whose only success is exit zero. @type {(args: readonly string[]) => Effect<Subprocess, 0, IoChannel>} */
    const git = args => step(gitStatus(args), code => code === 0
        ? pureOk(0)
        : refuse('ERR_CI_PUBLISH')(`git ${args.join(' ')}: exit code ${code}`))

    /** Quiet Git predicates use zero for true and one for false; other exits are errors. @type {(args: readonly string[]) => Effect<Subprocess, boolean, IoChannel>} */
    const gitTest = args => step(gitStatus(args), code => code === 0 || code === 1
        ? pureOk(code === 0)
        : refuse('ERR_CI_PUBLISH')(`git ${args.join(' ')}: exit code ${code}`))

    /** Compare trees, including the initial publication where no remote cache exists. @type {() => Effect<Subprocess, boolean, IoChannel>} */
    const hasNewInformation = () => {
        const local = history(gitTest(['show-ref', '--verify', '--quiet', localRef]))
        const remote = historyStep(local, present => present
            ? gitTest(['show-ref', '--verify', '--quiet', remoteRef])
            : pureOk(false))
        const same = step(remote, ([known, present]) => !present ? pureOk(true) : known
            ? gitTest(['diff', '--quiet', remoteRef, localRef, '--'])
            : pureOk(false))
        return mapStep(same, equal => !equal)
    }

    /** Capture plumbing output with literal argv on every platform. @type {(args: readonly string[]) => Effect<ExecFile, string, IoChannel>} */
    const gitOutput = args => mapStep(execFile('git', root === '.' ? args : ['-C', root, ...args]), ({ stdout }) => stdout.trim())

    /** One commit of a tree, with only the remote tip as parent (or a root). @type {(tree: string) => Effect<Subprocess | ExecFile, 0, IoChannel>} */
    const squash = tree => {
        const remote = gitTest(['show-ref', '--verify', '--quiet', remoteRef])
        const commit = step(remote, remote => gitOutput([
            'commit-tree', tree,
            ...(remote ? ['-p', remoteRef] : []),
            '-m', 'ci: publish cache additions',
        ]))
        return step(commit, commit => git(['update-ref', localRef, commit]))
    }

    /** Push normally, fetching and squashing after rejection, up to the push limit. @type {(remaining: number, afterRejection: (remaining: number) => Effect<Subprocess | ExecFile, 0, IoChannel>) => Effect<Subprocess | ExecFile, 0, IoChannel>} */
    const retryPush = (remaining, afterRejection) => {
        const pushed = attemptStep(git(['push', 'origin', 'build-cache']))
        return step(pushed, result => result[0] === 'ok'
            ? pureOk(0)
            : remaining === 1 ? pureError(result[1]) : afterRejection(remaining - 1))
    }

    /** Combine concurrent immutable paths without recording a merge parent. @type {(remaining: number) => Effect<Subprocess | ExecFile, 0, IoChannel>} */
    const reconcile = remaining => {
        const fetched = git(['fetch', 'origin', `build-cache:${remoteRef}`])
        // A conflict exits nonzero, so its tree is never committed.
        const merged = history(step(fetched, () => gitOutput(['merge-tree', '--write-tree', '--no-messages', '--allow-unrelated-histories', localRef, remoteRef])))
        const same = historyStep(merged, tree => gitTest(['diff', '--quiet', remoteRef, tree, '--']))
        const committed = step(same, ([same, tree]) => same ? pureOk(false) : mapStep(squash(tree), () => true))
        return step(committed, changed => changed ? retryPush(remaining, reconcile) : pureOk(0))
    }

    const publishAdditions = () => squashFirst
        ? step(squash(`${localRef}^{tree}`), () => retryPush(pushAttempts, reconcile))
        : retryPush(pushAttempts, reconcile)

    const changed = hasNewInformation()
    return step(changed, changed => changed ? publishAdditions() : pureOk(0))
}

/**
 * Publish from an explicit source checkout while preserving its branch/index.
 * A rejected push fetches and replays the union of immutable manifest entries
 * onto the latest remote parent, then retries without force pushing.
 * @type {(root: string) => Effect<Subprocess | ExecFile, 0, IoChannel>}
 */
export const publishFrom = root => publish(root, false)

/** @type {NodeProgram} */
export const main = () => exitStep(publish('.', true))
