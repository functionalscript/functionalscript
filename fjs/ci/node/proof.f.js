import { coverageJob, coverageSyncFlag, installNode, nodeVersionJobs, packageJob, packageJobId, packJob, packJobId, platformNodeSteps } from './module.f.js'
import { toSteps } from '../common/module.f.js'
import { environmentCommand } from '../environment/module.f.js'
import { actions, node, typescript } from '../config/module.f.js'
import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../asserts/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'

const steps = toSteps(platformNodeSteps())

const runs = steps.flatMap(s => s.run !== undefined ? [s.run] : [])

export const proof = {
    canonicalAstCheck: () => {
        const job = nodeVersionJobs().node
        assert(job !== undefined)
        const { steps: canonicalSteps } = job
        const matching = canonicalSteps.filter(step => step.run === environmentCommand('npm start deps'))
        assertEq(matching.length, 1)
        const [check] = matching
        assert(check !== undefined)
        assertEq(check.if, undefined)
        assertEq(check['continue-on-error'], true)
        assertEq(check['working-directory'], undefined)
        for (const command of ['tsc', 'npm start compile', 'npm start t']) {
            assertEq(canonicalSteps.find(step => step.run === environmentCommand(command))?.['continue-on-error'], undefined)
        }
        const checkout = canonicalSteps.findIndex(step => step.uses?.startsWith('actions/checkout@'))
        assert(checkout >= 0 && canonicalSteps.indexOf(check) > checkout)
    },
    fullSuite: () => {
        const job = nodeVersionJobs().node
        assert(job !== undefined)
        const tests = job.steps.filter(step => step.run === environmentCommand('npm start t'))
        assertEq(tests.length, 1)
        assertEq(tests[0]?.['continue-on-error'], undefined)
        assert(!job.steps.some(step => step.run === environmentCommand('npm run cov')))
    },
    packedConsumer: () => {
        const consumer = packageJob(undefined)
        assertEq(packageJobId, 'package')
        assertStructurallySame(consumer.needs, [packJobId])
        assertEq(entry(assertNotNullish(consumer.steps[0]), 'with')?.['node-version'], node)
        assertEq(entry(assertNotNullish(consumer.steps[0]), 'with')?.['package-manager-cache'], 'false')
        assertEq(consumer.steps[1]?.uses, `actions/download-artifact@${actions['actions/download-artifact']}`)
        assert(consumer.steps.every(step => !step.uses?.startsWith('actions/checkout@') && !step.uses?.startsWith('jdx/mise-action@')))
        assert(consumer.steps.some(step => step.run === 'npx tsc'))
    },
    // Each other Node installs and runs the package after the whole check of
    // the pinned one, which comes back for the steps that cache the success.
    otherNodes: () => {
        const { steps } = packageJob(undefined, { versions: ['1.2.3', '4.5.6'], commands: ['one', 'two'] })
        const { steps: pinned } = packageJob(undefined)
        assertStructurallySame(steps.slice(0, pinned.length), pinned)
        const rest = steps.slice(pinned.length)
        const install = /** @type {const} */ ('npm install --engine-strict "packed@file:$(echo *.tgz)"')
        assertStructurallySame(
            rest.map(step => step.run ?? entry(step, 'with')?.['node-version']),
            ['1.2.3', install, 'one', 'two', '4.5.6', install, 'one', 'two', node])
        for (const step of rest) {
            assertEq(step['working-directory'], step.run === undefined ? undefined : '${{ runner.temp }}/consumer')
            if (step.run === undefined) { assertStructurallySame(step, { ...pinned[0], with: { 'package-manager-cache': 'false', 'node-version': assertNotNullish(entry(step, 'with'))['node-version'] } }) }
        }
    },
    producer: () => {
        assertEq(packJobId, 'pack')
        assertStructurallySame(packJob.steps.map(step => step.uses ?? step.run), [
            `actions/checkout@${actions['actions/checkout']}`,
            `test "$(env node --version)" = "v${node}"`,
            `test "$(env tsc --version)" = "Version ${typescript.version}"`,
            environmentCommand('npm ci'),
            'mkdir "$RUNNER_TEMP/consumer"',
            environmentCommand('npm pack --pack-destination "$RUNNER_TEMP/consumer"'),
            `actions/upload-artifact@${actions['actions/upload-artifact']}`,
        ])
        assertStructurallySame(entry(assertNotNullish(packJob.steps.at(-1)), 'with'), {
            name: entry(assertNotNullish(entry(assertNotNullish(packageJob(undefined).steps[1]), 'with')), 'name'),
            path: '${{ runner.temp }}/consumer/*.tgz',
            'if-no-files-found': 'error',
        })
        assert(!nodeVersionJobs().node?.steps.some(step => step.run?.includes('npm pack') === true || step.uses?.startsWith('actions/upload-artifact@') === true))
    },
    coverage: () => {
        assertStructurallySame(coverageJob().steps.flatMap(step => step.run === undefined ? [] : [step.run]), [
            `test "$(env node --version)" = "v${node}"`,
            environmentCommand('npm ci'),
            environmentCommand('npm start cov node'),
        ])
        const synced = coverageJob(true)
        assertStructurallySame(synced.permissions, { contents: 'write' })
        assertEq(synced.steps.at(-1)?.run, environmentCommand(`npm start -- cov node ${coverageSyncFlag}`))
        assertStructurallySame(synced.steps.at(-1)?.env, {
            GIT_AUTHOR_NAME: 'github-actions[bot]',
            GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
            GIT_COMMITTER_NAME: 'github-actions[bot]',
            GIT_COMMITTER_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
        })
        assertEq(coverageJob(false).permissions, undefined)
    },
    steps: () => {
        assertStructurallySame(
            steps.map(s => s.uses ?? s.run),
            [
                `actions/setup-node@${actions['actions/setup-node']}`,
                `actions/checkout@${actions['actions/checkout']}`,
                'node --test --test-concurrency=4 ./fjs/emergent_testing/js-only-parts/*.mjs',
            ])
        assertEq(entry(assertNotNullish(steps[0]), 'with')?.['node-version'], node)
    },
    // No `npm ci`. There is nothing to install: `package.json` declares no
    // runtime dependency, and its one `devDependency` is types. A step that
    // installed a directory nothing opens is a minute of six runners.
    noDependencyInstall: () => assert(
        !runs.some(run => run.startsWith('npm ci')),
        `unexpected dependency install: ${runs.join(' | ')}`),
    noGlobalInstall: () => assert(
        !runs.some(run => run.startsWith('npm install -g')),
        'platform tests must use the checkout'),
    // Extra `setup-node` inputs ride along with the pinned Node, and none of
    // them replaces it.
    installNodeInputs: () => assertStructurallySame(
        entry(installNode({
            'registry-url': 'https://registry.example/',
            'node-version': '22.x',
        }), 'with'),
        { 'registry-url': 'https://registry.example/', 'node-version': node }),
}
