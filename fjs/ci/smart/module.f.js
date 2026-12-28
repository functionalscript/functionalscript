/**
 * Skip successful jobs before assigning runners. On a miss, the original
 * steps supply the individual check contracts and the work that runs.
 * Shared setup runs when any check needs it.
 *
 * @module
 *
 * @import { Job, Jobs, Step } from '../common/types.ts'
 * @import { Check, Platform, Rung } from './types.ts'
 */

import { array, or, string } from '../../rtti/module.f.js'
import { identity } from '../../types/function/module.f.js'
import { definedEntries } from '../../types/object/module.f.js'
import { stepSchema, uses } from '../common/module.f.js'
import { images, jobTimeout } from '../config/module.f.js'
import { miseDevelop, miseInstall } from '../mise/module.f.js'
import { hostProofs, packageJobId } from '../node/module.f.js'
import { fromValues, values } from '../../types/set/module.f.js'
import { compare as irCompare, prepare as irPrepare, writes as irWrites } from '../ir_self_compile/module.f.js'
import { install as miriInstall } from '../miri/module.f.js'
import { compare as irWasmCompare, prepare as irWasmPrepare, writes as irWasmWrites } from '../ir_wasm_self_compile/module.f.js'
import { compare as selfCompare, prepare as selfPrepare, writes as selfWrites } from '../self_compile/module.f.js'

export const checkSchema = /** @type {const} */ ({
    id: string,
    rung: or('fjs', 'js', 'ts', 'rust'),
    steps: array(stepSchema),
})

export const checksSchema = array(checkSchema)

export const platformSchema = /** @type {const} */ ({
    os: string,
    version: string,
    architecture: string,
})

const shellPrefixes = /** @type {const} */ (['mise exec -- ', 'mise -E spidermonkey exec -- ', 'env '])

const botIdentity = /** @type {const} */ ({
    GIT_AUTHOR_NAME: 'github-actions[bot]',
    GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
})

const checkout = uses('actions/checkout', { 'fetch-depth': '1' })
const fetchCache = /** @type {const} */ ({
    run: 'git fetch --depth 1 origin build-cache:build-cache build-cache:refs/remotes/origin/build-cache',
    'continue-on-error': true,
})
const canPublish = /** @type {const} */ ("github.actor != 'dependabot[bot]' && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)")

/** @type {(value: string) => string} */
const expression = value => '${{ ' + value + ' }}'

/**
 * Only a successful lookup may expose hits, even if a failing command left
 * partial output. The lookup never publishes.
 *
 * @type {(ids: readonly string[]) => Job}
 */
const lookupJob = ids => ({
    'runs-on': images.ubuntu.arm,
    'timeout-minutes': jobTimeout,
    permissions: { contents: 'read' },
    outputs: Object.fromEntries(ids.map(id => [
        `hit-${id}`, expression(`steps.lookup.outcome == 'success' && steps.lookup.outputs.hit-${id}`),
    ])),
    steps: [
        { ...checkout, id: 'checkout', 'continue-on-error': true },
        { ...miseInstall.step, id: 'mise', 'continue-on-error': true },
        { ...fetchCache, id: 'fetch' },
        {
            id: 'lookup',
            if: "steps.checkout.outcome == 'success' && steps.mise.outcome == 'success' && steps.fetch.outcome == 'success'",
            run: miseDevelop('npm start ci lookup'),
            shell: 'bash',
            'continue-on-error': true,
        },
    ],
})

/** @type {(id: string, condition: string, develop?: typeof miseDevelop) => Step} */
const report = (id, condition, develop = miseDevelop) => ({
    run: develop(`npm start ci report ${id}`),
    shell: 'bash',
    if: condition,
    env: botIdentity,
    'continue-on-error': true,
})

/** @type {(condition: string, develop?: typeof miseDevelop) => Step} */
const publish = (condition, develop = miseDevelop) => ({
    run: develop('npm start ci publish'),
    shell: 'bash',
    if: condition,
    env: {
        ...botIdentity,
        GIT_COMMITTER_NAME: botIdentity.GIT_AUTHOR_NAME,
        GIT_COMMITTER_EMAIL: botIdentity.GIT_AUTHOR_EMAIL,
    },
    'continue-on-error': true,
})

/** The command inside an environment wrapper or an injected step. */
/** @type {(step: Step) => string} */
const command = step => {
    const run = step.env?.FJS_CI_RUN ?? step.run ?? ''
    const prefix = shellPrefixes.find(value => run.startsWith(value))
    return prefix === undefined ? run : run.slice(prefix.length)
}

/** @type {(step: Step, action: string) => boolean} */
const isAction = (step, action) => step.uses?.startsWith(`${action}@`) === true

/** @type {(step: Step) => boolean} */
const isEnvironmentSetup = step => isAction(step, 'jdx/mise-action')

/** Each check's terminal work. Installs and version checks are shared below. */
/** @type {(jobId: string, step: Step) => string | undefined} */
const checkId = (jobId, step) => {
    const run = command(step)
    return jobId === 'deno' || jobId === 'bun' ? 'suite'
        : run.startsWith('cargo ') ? 'rust'
        : run === hostProofs || run === 'npm start t' ? 'suite'
        : run === 'tsc' ? 'tsc'
        : run === 'npm start compile' ? 'compile'
        : run === 'npm run sm c' ? 'spidermonkey-compile'
        : run === 'npm run sm t' ? 'spidermonkey-suite'
        : run === selfCompare ? 'self-compile'
        : run === irCompare ? 'ir-self-compile'
        : run === irWasmCompare ? 'ir-wasm-self-compile'
        : undefined
}

/** @type {(id: string) => Rung} */
const rung = id => id === 'rust' ? 'rust'
    : id === 'tsc' ? 'ts'
    : id === 'compile' || id === 'spidermonkey-compile' || id === 'self-compile' ? 'fjs'
    : 'js'

/**
 * Which checks require a step. The command strings are generated operations,
 * not source code: this adapter does not inspect the files a command reads.
 *
 * @type {(jobId: string, ids: readonly string[], step: Step) => readonly string[]}
 */
const dependencies = (jobId, ids, step) => {
    const own = checkId(jobId, step)
    const run = command(step)
    return own !== undefined ? [own]
        : run === 'npm ci' ? ids.filter(id => id !== 'rust' && !id.startsWith('spidermonkey-'))
        : isAction(step, 'dtolnay/rust-toolchain') || run.includes('rustc --version') || run.includes('wasmtime --version') || run.includes('wasmer --version') || run === miriInstall
            || run === 'sudo apt-get update && sudo apt-get install -y gcc-multilib libc6-dev-i386' ? ['rust']
        : run.includes('js --version') || run === 'mise -E spidermonkey install --locked http:spidermonkey'
            || run.startsWith('mise -E spidermonkey lock http:spidermonkey --platform ')
            ? ids.filter(id => id.startsWith('spidermonkey-'))
        : run.includes('tsc --version') ? ids.filter(id => id === 'tsc')
        : run === selfPrepare || selfWrites.some(write => write === run) ? ids.filter(id => id === 'self-compile')
        : run === irPrepare || irWrites.some(write => write === run) ? ids.filter(id => id === 'ir-self-compile')
        : run === irWasmPrepare || irWasmWrites.some(write => write === run) ? ids.filter(id => id === 'ir-wasm-self-compile')
        : isEnvironmentSetup(step) || run.includes('node --version') ? ids
        : []
}

/** @type {(ids: readonly string[]) => string} */
const misses = ids => ids.map(id => `steps.init.outputs.hit-${id} != 'true'`).join(' || ')

/** @type {(image: string) => Platform} */
export const platform = image => {
    const [os, version] = image.split('-')
    return {
        os,
        version,
        architecture: image.endsWith('-arm') || os === 'macos' && !image.endsWith('-intel') ? 'arm64' : 'x64',
    }
}

/**
 * A check records all of its prerequisites in their execution order. The
 * mise environment and checkout are fixed by the protocol and its tool pins.
 *
 * @type {(jobId: string, job: Job) => readonly Check[]}
 */
export const checks = (jobId, job) => {
    const work = job.steps.filter(step => !isAction(step, 'actions/checkout'))
    const ids = values(fromValues(work.flatMap(step => {
        const id = checkId(jobId, step)
        return id === undefined ? [] : [id]
    })))
    return ids.map(id => ({
        id,
        rung: rung(id),
        steps: work.filter(step => dependencies(jobId, ids, step).includes(id)),
    }))
}

/**
 * An explicit status check keeps GitHub from skipping all required jobs
 * when lookup fails. Preserve the original job's prerequisites.
 *
 * `required` names the cached jobs whose miss runs this one: a cached job
 * itself, or every consumer of a producer.
 * @type {(required: readonly string[], source: Job) => {readonly needs: readonly string[], readonly if: string}}
 */
const jobGate = (required, source) => {
    const needs = source.needs ?? []
    const missing = required.map(name => `needs.lookup.outputs.hit-${name} != 'true'`).join(' || ')
    const conditions = /** @type {const} */ ([
        '!cancelled()',
        ...needs.map(name => `needs.${name}.result == 'success'`),
        ...(source.if === undefined ? [] : [`(${source.if})`]),
        `(needs.lookup.result != 'success' || ${missing})`,
    ])
    return { needs: [...needs, 'lookup'], if: expression(conditions.join(' && ')) }
}

/** @type {(jobId: string, source: Job) => readonly Step[]} */
const cachedSteps = (jobId, source) => {
    const success = /** @type {const} */ (`success() && ${canPublish}`)
    // Coverage has already synchronized build-cache as part of its own batch.
    if (jobId === 'cov') {
        return [...source.steps, report('job', success), publish(success)]
    }
    // The consumer must finish testing the tarball before any source files
    // are present. Its pinned Node can then run the cache commands directly.
    if (jobId === packageJobId) {
        const ready = /** @type {const} */ (`${success} && steps.checkout.outcome == 'success'`)
        return [
            ...source.steps,
            { ...checkout, id: 'checkout', if: success, 'continue-on-error': true },
            { ...fetchCache, if: ready },
            report('job', ready, identity),
            publish(ready, identity),
        ]
    }
    const plan = checks(jobId, source)
    const ids = plan.map(({ id }) => id)
    const work = source.steps.filter(step =>
        !isAction(step, 'actions/checkout')
        && !isEnvironmentSetup(step)
        && !isAction(step, 'actions/setup-node'))
    // The generator drift check and demo rebuild stay uncached. Their Node
    // version check must still run when all of the cacheable checks hit.
    const uncachedShell = work.some(step =>
        shellPrefixes.some(prefix => step.run?.startsWith(prefix) === true) && dependencies(jobId, ids, step).length === 0)
    const gated = work.flatMap((step, index) => {
        const depends = dependencies(jobId, ids, step)
        const uncachedPrerequisite = uncachedShell && command(step).includes('node --version')
        const condition = depends.length === 0 || uncachedPrerequisite
            ? {} : { if: misses(depends) }
        const own = checkId(jobId, step)
        const last = own !== undefined && !work.slice(index + 1).some(next => checkId(jobId, next) === own)
        return [
            { ...step, ...condition },
            ...(last ? [report(own, `steps.init.outcome == 'success' && ${misses([own])}`)] : []),
        ]
    })
    return [
        checkout,
        ...source.steps.filter(isEnvironmentSetup),
        fetchCache,
        {
            id: 'init',
            run: miseDevelop('npm start ci init'),
            shell: 'bash',
            // Missing hit flags run the checks when lookup is unavailable.
            'continue-on-error': true,
        },
        ...gated,
        // Job records use the root tree alone. A failed job can still publish
        // earlier checks if initialization supplied their manifests.
        report('job', success),
        publish(`(success() || steps.init.outcome == 'success') && ${canPublish}`),
    ]
}

/**
 * `producers` are uncached: a successful-check cache restores no artifact, so
 * a producer runs, with its own steps, whenever a cached job that needs it
 * misses, and is skipped with them otherwise.
 *
 * @type {(jobs: Jobs, producers?: Jobs) => Jobs}
 */
export const smartJobs = (jobs, producers = {}) => {
    const entries = definedEntries(jobs)
    const ids = entries.map(([id]) => id)
    return {
        ...(ids.length === 0 ? {} : { lookup: lookupJob(ids) }),
        ...Object.fromEntries(entries.map(([id, job]) => [id, {
            ...job,
            ...jobGate([id], job),
            permissions: { contents: 'write' },
            steps: cachedSteps(id, job),
        }])),
        ...Object.fromEntries(definedEntries(producers).map(([id, job]) => [id, {
            ...job,
            ...jobGate(entries.flatMap(([consumer, { needs }]) => needs?.includes(id) === true ? [consumer] : []), job),
        }])),
    }
}
