/**
 * CI step builders for Node.js: installation, source checks, coverage, and
 * the packed package's producer and separate consumer.
 *
 * @module
 *
 * @import { Job, Jobs, MetaStep, Step } from '../common/types.ts'
 * @import { PackageConsumer, PackageNodes } from '../types.ts'
 */

import { images, jobTimeout, node, typescript } from '../config/module.f.js'
import { install, test, ubuntuArm, uses } from '../common/module.f.js'
import { environmentCommand, environmentSteps, environmentVersionStep } from '../environment/module.f.js'
import { consumerDirectory, packageCheckSteps, packageNodeSteps } from '../package/module.f.js'

/** The isolated consumer job, after {@link packJobId} uploads its tarball. */
export const packageJobId = /** @type {const} */ ('package')

/** The producer job: it packs the tarball {@link packageJobId} tests. */
export const packJobId = /** @type {const} */ ('pack')

/** One artifact shared by the producer and the consumer in the same run. */
const packageArtifact = /** @type {const} */ ('package-tarball')

/**
 * Installs the pinned Node through `setup-node`. Every job that installs Node
 * this way installs the selected release; `inputs` are any further
 * `setup-node` inputs the job needs, such as the publish job's `registry-url`.
 * The pin is written last, so an input cannot replace it.
 *
 * @type {(inputs?: Record<string, string>) => Step}
 */
export const installNode = inputs =>
    uses('actions/setup-node', { ...inputs, 'node-version': node })

/**
 * @type {() => MetaStep}
 */
export const nodeVersionStep = () =>
    environmentVersionStep('node --version', `v${node}`)


const tscVersionStep = environmentVersionStep(
    'tsc --version', `Version ${typescript.version}`)

/**
 * The host proofs in four processes at once. Each entry holds a fourth of the
 * proofs. Node's default runs fewer files at once than the machine has cores.
 */
export const hostProofs = /** @type {const} */ ('node --test --test-concurrency=4 ./fjs/emergent_testing/js-only-parts/*.mjs')

/**
 * The Windows platform jobs run host-JS proofs from the checked-out source.
 * No global CLI or runtime dependencies are needed; Node supplies the host.
 *
 * @type {() => readonly MetaStep[]}
 */
export const platformNodeSteps = () => [
    install(installNode()),
    test({ run: hostProofs }),
]

/** Only the repository's permitted CI runs publish module successes. @type {string} */
export const coverageSyncFlag = "${{ github.actor != 'dependabot[bot]' && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository) && '--sync' || '' }}"

/** Isolated coverage, optionally synchronizing successful manifests. @type {(synchronize?: boolean) => Job} */
export const coverageJob = (synchronize = false) => ({
    ...ubuntuArm([
        nodeVersionStep(),
        ...environmentSteps(['npm ci']),
        test({
            run: environmentCommand(synchronize ? `npm start -- cov node ${coverageSyncFlag}` : 'npm start cov node'),
            ...(synchronize ? { env: {
                GIT_AUTHOR_NAME: 'github-actions[bot]',
                GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
                GIT_COMMITTER_NAME: 'github-actions[bot]',
                GIT_COMMITTER_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
            } } : {}),
        }),
    ]),
    ...(synchronize ? { permissions: { contents: 'write' } } : {}),
})

/**
 * The canonical source job's steps, the project's own checks after its tests.
 *
 * @type {(extra: readonly MetaStep[]) => readonly MetaStep[]}
 */
const nodeSteps = extra => [
    nodeVersionStep(),
    tscVersionStep,
    ...environmentSteps(['npm ci', 'tsc']),
    // Temporary until every authored file forms a generic AST (module-dependency-graph-command.md).
    test({ run: environmentCommand('npm start deps'), 'continue-on-error': true }),
    ...environmentSteps(['npm start compile', 'npm start t']),
    ...extra,
    ...environmentSteps(['npm run gen']),
    test({ run: 'git add -A && git diff --cached --exit-code' }),
]

/** @type {(extra?: readonly MetaStep[]) => Jobs} */
export const nodeVersionJobs = (extra = []) => ({
    node: ubuntuArm(nodeSteps(extra)),
})

/**
 * Packs the tarball and uploads it for {@link packageJob}. `npm pack` runs the
 * declaration-producing `prepack` hook, hence the dependencies and the
 * compiler. The job tests nothing and has no success to cache: it exists so
 * the consumer waits for a tarball rather than for the source checks.
 *
 * @type {Job}
 */
export const packJob = ubuntuArm([
    nodeVersionStep(),
    tscVersionStep,
    ...environmentSteps(['npm ci']),
    test({ run: `mkdir ${consumerDirectory}` }),
    ...environmentSteps([`npm pack --pack-destination ${consumerDirectory}`]),
    test(uses('actions/upload-artifact', {
        name: packageArtifact,
        path: '${{ runner.temp }}/consumer/*.tgz',
        'if-no-files-found': 'error',
    })),
])

/** A Node of the consumer's, with no cache of a package manager. @type {(version: string) => Step} */
const consumerNode = version =>
    uses('actions/setup-node', { 'package-manager-cache': 'false', 'node-version': version })

/**
 * Tests the producer's exact tarball with consumer tooling on a fresh runner.
 * No checkout, mise or successful-check cache can supply missing package files.
 * The pinned Node comes back after `nodes`, since the steps that cache the
 * job's success run on it.
 * @type {(consumer: PackageConsumer | undefined, nodes?: PackageNodes) => Job}
 */
export const packageJob = (consumer, nodes) => ({
    'runs-on': images.ubuntu.arm,
    'timeout-minutes': jobTimeout,
    needs: [packJobId],
    steps: [
        consumerNode(node),
        uses('actions/download-artifact', {
            name: packageArtifact,
            path: '${{ runner.temp }}/consumer',
        }),
        ...packageCheckSteps(consumer),
        ...(nodes === undefined ? [] : [
            ...nodes.versions.flatMap(version => [consumerNode(version), ...packageNodeSteps(nodes.commands)]),
            consumerNode(node),
        ]),
    ],
})
