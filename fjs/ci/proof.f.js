/** @import { Dir, State } from '../effects/node/virtual/types.ts'
 * @import { GitHubAction, MetaStep, Os, Architecture } from './common/types.ts'
 */
import { ci, main } from './module.f.js'
import { main as ownMain, packageConsumer } from './self/module.f.js'
import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../asserts/module.f.js'
import { exitCode, ioError, nodeCommands } from '../effects/node/module.f.js'
import { emptyState, virtualAt, virtualOperationMap } from '../effects/node/virtual/module.f.js'
import { partialRun } from '../effects/mock/module.f.js'
import { utf8ToString } from '../text/utf8/module.f.js'
import { error, unwrap } from '../types/result/module.f.js'
import { parse as jsonParse, toJson } from '../media/json/module.f.js'
import { install, test, parseGitHubAction, ubuntuArm, uses } from './common/module.f.js'
import { images, jobTimeout, node, typescript, wasmPlatformTimeout } from './config/module.f.js'
import { rustPlatformCommands, wasmTargets } from './rust/module.f.js'
import { empty } from '../types/bit_vec/module.f.js'
import { definedEntries } from '../types/object/module.f.js'
import { coverageSyncFlag, packageJob, packageJobId, packJobId } from './node/module.f.js'
import { entry } from '../types/object/entry/module.f.js'
/** @type {(root: Dir, names: readonly string[]) => Dir} */
const directory = (root, names) => names.reduce((dir, name) => {
    const value = entry(dir, name)
    assert(typeof value === 'object' && !(value instanceof Array))
    return value
}, root)
/** @type {(state: State, name: string) => GitHubAction} */
const workflow = (state, name) => {
    const value = entry(directory(state.root, ['.github', 'workflows']), name)
    assert(value instanceof Array && value[0] !== undefined)
    return unwrap(parseGitHubAction(unwrap(jsonParse(utf8ToString(value[0])))))
}
/** @type {(rust: boolean, extra?: (o: Os, a: Architecture) => readonly MetaStep[], smart?: boolean) => GitHubAction} */
const generate = (rust, extra = () => [], smart = false) => {
    const [state, result] = virtualAt(rust ? { 'Cargo.toml': [empty] } : {})(ci({ nodeExtra: extra, smart }))
    assertEq(exitCode(result), 0)
    assertEq(Object.keys(state.root).filter(name => name.startsWith('gen.')).length, 0)
    return workflow(state, 'gen.ci.yml')
}
/** @type {(gha: GitHubAction, id: string, fragment: string) => boolean} */
const has = (gha, id, fragment) => entry(gha.jobs, id)?.steps.some(step => (step.env?.FJS_CI_RUN ?? step.run)?.includes(fragment)) === true
export const proof = {
    matrix: () => {
        const gha = generate(true)
        assertEq(Object.keys(gha.jobs).length, 13)
        assertEq(gha.permissions.contents, 'read')
        assertEq(gha.concurrency?.['cancel-in-progress'], true)
        for (const o of /** @type {const} */ (['ubuntu', 'macos', 'windows'])) {
            for (const a of /** @type {const} */ (['intel', 'arm'])) {
                const id = `${o}-${a}`
                const job = entry(gha.jobs, id)
                assert(job !== undefined)
                assertEq(job['runs-on'], entry(entry(images, o), a))
                assertEq(job['timeout-minutes'], id === 'ubuntu-arm' ? wasmPlatformTimeout : jobTimeout)
                assert(job.steps.some(step => step.uses?.startsWith('jdx/mise-action@')))
                assert(!job.steps.some(step => step.uses?.startsWith('cachix/')))
                for (const command of rustPlatformCommands) { assert(has(gha, id, command), `${id}: ${command}`) }
                assertEq(has(gha, id, 'node --test --test-concurrency=4 ./fjs/emergent_testing/js-only-parts/*.mjs'), a === 'arm')
            }
        }
        assert(has(gha, 'ubuntu-intel', '--target i686-unknown-linux-gnu'))
        assert(has(gha, 'windows-intel', '--target i686-pc-windows-msvc'))
        for (const target of wasmTargets) { assert(has(gha, 'ubuntu-arm', `--target ${target}`), target) }
        assert(has(gha, 'ubuntu-arm', 'cargo fmt -- --check'))
        assertEq(gha.jobs.spidermonkey?.['runs-on'], images.ubuntu.arm)
        for (const id of Object.keys(gha.jobs).filter(id => id !== 'spidermonkey')) {
            assert(!has(gha, id, 'spidermonkey'), id)
            assert(!has(gha, id, 'npm run sm '), id)
        }
        assert(!has(gha, 'spidermonkey', 'cargo '))
        assert(has(gha, 'spidermonkey', 'npm run sm c'))
        assert(has(gha, 'spidermonkey', 'npm run sm t'))
        for (const command of ['tsc', 'npm start deps', 'npm start compile', 'npm start t', 'npm run gen', 'git diff --cached --exit-code']) { assert(has(gha, 'node', command), command) }
        assert(has(gha, 'deno', 'deno test -A ./fjs/emergent_testing/fjs-only.mjs'))
        assert(has(gha, 'bun', 'bun test --timeout 30000 ./fjs/emergent_testing/fjs-only.mjs'))
    },
    noRust: () => {
        const gha = generate(false)
        for (const id of Object.keys(gha.jobs)) { assert(!has(gha, id, 'cargo '), id) }
        assert(has(gha, 'spidermonkey', 'npm run sm t'))
    },
    injected: () => {
        for (const command of ['printenv FOO', 'echo "env ready"', 'env FOO=value node extra.mjs', 'echo "$(env node --version)"', 'echo "${{ matrix.name }}"', 'false; echo done', 'cd dir && node extra.mjs', 'NODE_OPTIONS=x node extra.mjs']) {
            for (const kind of [test, install]) {
                const gha = generate(false, (o, a) => [kind({ run: `${command} # ${o}-${a}`, env: { EXTRA: 'kept' } }), test(uses('actions/cache')), { type: 'rust' }])
                for (const o of /** @type {const} */ (['ubuntu', 'macos', 'windows'])) {
                    for (const a of /** @type {const} */ (['intel', 'arm'])) {
                        const id = `${o}-${a}`
                        const steps = entry(gha.jobs, id)?.steps
                        assert(steps !== undefined)
                        const index = steps.findIndex(step => step.env?.FJS_CI_RUN === `${command} # ${id}`)
                        const checkout = steps.findIndex(step => step.uses?.startsWith('actions/checkout@'))
                        assert(index > checkout && checkout >= 0, id)
                        assertEq(steps[Number(index)]?.env?.EXTRA, 'kept')
                        assert(steps[Number(index)]?.run?.includes('bash -e -c "$FJS_CI_RUN"') === true)
                        assert(steps.some(step => step.uses?.startsWith('actions/cache@')))
                    }
                }
            }
        }
    },
    packageAndPublish: () => {
        const [state, result] = virtualAt({})(ownMain())
        assertEq(exitCode(result), 0)
        const gha = workflow(state, 'gen.ci.yml')
        const steps = entry(gha.jobs, packageJobId)?.steps
        assert(steps !== undefined)
        assert(steps.some(step => step['working-directory'] !== undefined && step.run?.includes(packageConsumer.module)))
        for (const step of steps.filter(step => step['working-directory'] !== undefined)) {
            assert(!step.run?.startsWith('mise ') && !step.run?.startsWith('pixi '))
        }
        assert(steps.some(step => step.uses?.startsWith('actions/setup-node@') && entry(step, 'with')?.['package-manager-cache'] === 'false'))
        const pub = workflow(state, 'gen.npm-publish.yml')
        assert(Object.keys(pub.jobs).length > 0)
        assert(toJson(pub).includes(node))
        assert(toJson(pub).includes(typescript.version))
    },
    defaultsAndSmart: () => {
        const [state, result] = virtualAt({})(main())
        assertEq(exitCode(result), 0)
        assertEq(Object.keys(workflow(state, 'gen.ci.yml').jobs).length, 13)
        assert(has(generate(true, () => [], true), 'node', 'ci init'))
        const [, queued] = virtualAt({})(ci({ nodeExtra: () => [], mergeQueueOnly: ['macos'] }))
        assertEq(exitCode(queued), 0)
        // A project's own long check is one more canonical job: given the
        // environment and the cache gate, with the limit it was built with,
        // and no platform's Rust pin for the hyphen in its name.
        const standalone = ubuntuArm([test({ run: 'npm start t' })])
        const [long, added] = virtualAt({ 'Cargo.toml': [empty] })(ci({
            nodeExtra: () => [],
            sourceJobs: { 'long-check': { ...standalone, 'timeout-minutes': 64 } },
            extraJobs: { standalone },
            smart: true,
        }))
        assertEq(exitCode(added), 0)
        const own = workflow(long, 'gen.ci.yml')
        assertEq(Object.keys(own.jobs).length, 16)
        assertStructurallySame(own.jobs.standalone, standalone)
        assertEq(own.jobs.lookup?.outputs?.['hit-standalone'], undefined)
        assertStructurallySame(own.jobs['long-check']?.needs, ['lookup'])
        assertEq(own.jobs['long-check']?.['timeout-minutes'], 64)
        assert(has(own, 'long-check', 'ci init') && has(own, 'long-check', 'npm start t'))
        assert(own.jobs['long-check']?.steps.some(step => step.uses?.startsWith('jdx/mise-action@')) === true)
        assert(!has(own, 'long-check', 'rustc --version') && has(own, 'ubuntu-arm', 'rustc --version'))
    },
    artifactConsumer: () => {
        for (const smart of [false, true]) {
            const gha = generate(true, () => [], smart)
            const producer = entry(gha.jobs, packJobId)
            const consumer = entry(gha.jobs, packageJobId)
            assert(producer !== undefined && consumer !== undefined)
            // The producer is gated on its consumer's miss alone, and caches nothing.
            assertStructurallySame(producer.needs, smart ? ['lookup'] : undefined)
            assertEq(producer.if, smart ? "${{ !cancelled() && (needs.lookup.result != 'success' || needs.lookup.outputs.hit-package != 'true') }}" : undefined)
            assertEq(producer.permissions, undefined)
            assertEq(producer['runs-on'], images.ubuntu.arm)
            assertEq(producer['timeout-minutes'], jobTimeout)
            assertEq(gha.jobs.lookup?.outputs?.['hit-pack'], undefined)
            for (const cache of ['ci init', 'ci report', 'ci publish']) { assert(!has(gha, packJobId, cache)) }
            assertEq(gha.jobs.node?.if?.includes('hit-package'), smart ? false : undefined)
            assert(!has(gha, 'node', 'npm pack'))
            assertStructurallySame(consumer.needs, smart ? [packJobId, 'lookup'] : [packJobId])
            assertEq(consumer['runs-on'], images.ubuntu.arm)
            assertEq(consumer['timeout-minutes'], jobTimeout)
            assertEq(consumer.if?.includes("needs.pack.result == 'success'"), smart ? true : undefined)
            assertStructurallySame(consumer.permissions, smart ? { contents: 'write' } : undefined)
            // Only after the clean consumer has passed may cache reporting check out the source.
            const original = packageJob(undefined).steps
            const checks = consumer.steps.slice(0, original.length)
            assertStructurallySame(checks, original)
            assert(checks.every(step => step.if === undefined && step['continue-on-error'] === undefined))
            assert(!checks.some(step => step.uses?.startsWith('actions/checkout@')))
            assert(!consumer.steps.some(step => step.uses?.startsWith('jdx/mise-action@') || step.run?.startsWith('mise ')))
            const tail = consumer.steps.slice(original.length)
            assertEq(tail[0]?.uses?.startsWith('actions/checkout@'), smart ? true : undefined)
            assertEq(has(gha, packageJobId, 'ci report job'), smart)
            assertEq(has(gha, packageJobId, 'ci publish'), smart)
            assert(!has(gha, packageJobId, 'ci init'))
            assert(!has(gha, packageJobId, 'npm pack'))
            assert(!has(gha, packJobId, ' good.mts'))
            assert(!producer.steps.some(step => step['working-directory'] !== undefined || step.uses?.startsWith('actions/setup-node@')))

            assertStructurallySame(producer.steps.map(step => step.uses?.split('@')[0] ?? step.run), [
                'actions/checkout',
                'jdx/mise-action',
                `test "$(mise exec -- node --version)" = "v${node}"`,
                `test "$(mise exec -- tsc --version)" = "Version ${typescript.version}"`,
                'mise exec -- npm ci',
                'mkdir "$RUNNER_TEMP/consumer"',
                'mise exec -- npm pack --pack-destination "$RUNNER_TEMP/consumer"',
                'actions/upload-artifact',
            ])
            for (const step of producer.steps) {
                assertEq(step.if, undefined)
                assertEq(step['continue-on-error'], undefined)
            }
            const artifact = producer.steps.at(-1)
            assert(artifact !== undefined)
            assertEq(entry(assertNotNullish(entry(artifact, 'with')), 'name'), 'package-tarball')
            assertEq(entry(artifact, 'with')?.path, '${{ runner.temp }}/consumer/*.tgz')
            assertEq(entry(artifact, 'with')?.['if-no-files-found'], 'error')
            const setup = consumer.steps[0]
            const download = consumer.steps[1]
            assert(setup?.uses?.startsWith('actions/setup-node@') === true)
            assertEq(entry(setup, 'with')?.['node-version'], node)
            assertEq(entry(setup, 'with')?.['package-manager-cache'], 'false')
            assert(download?.uses?.startsWith('actions/download-artifact@') === true)
            assertEq(entry(assertNotNullish(entry(download, 'with')), 'name'), entry(assertNotNullish(entry(artifact, 'with')), 'name'))
            assertEq(entry(download, 'with')?.path, '${{ runner.temp }}/consumer')
            assert(has(gha, packageJobId, `typescript@${typescript.version}`))
            assert(has(gha, packageJobId, 'npx tsc'))
            for (const step of checks.filter(step => step.run !== undefined)) {
                assertEq(step['working-directory'], entry(download, 'with')?.path)
            }
        }
    },
    coverage: () => {
        for (const smart of [false, true]) {
            const gha = generate(true, () => [], smart)
            const cov = gha.jobs.cov
            assert(cov !== undefined)
            assertEq(cov['runs-on'], images.ubuntu.arm)
            assertEq(cov['timeout-minutes'], jobTimeout)
            assertEq(cov.if?.includes("needs.lookup.outputs.hit-cov != 'true'"), smart ? true : undefined)
            assertStructurallySame(cov.needs, smart ? ['lookup'] : undefined)
            assertStructurallySame(cov.permissions, smart ? { contents: 'write' } : undefined)
            assert(cov.steps[0]?.uses?.startsWith('actions/checkout@') === true)
            assert(cov.steps[1]?.uses?.startsWith('jdx/mise-action@') === true)
            assertEq(entry(assertNotNullish(cov.steps[1]), 'with')?.install_args, '--locked')
            assertStructurallySame(cov.steps.slice(2, 5).map(step => step.run), [
                `test "$(mise exec -- node --version)" = "v${node}"`,
                'mise exec -- npm ci',
                smart ? `mise exec -- npm start -- cov node ${coverageSyncFlag}` : 'mise exec -- npm start cov node',
            ])
            assert(cov.steps.slice(0, 5).every(step => step.if === undefined && step['continue-on-error'] === undefined))
            assert(!has(gha, 'cov', 'ci init'))
            assertEq(has(gha, 'cov', 'ci report job'), smart)
            assertEq(has(gha, 'cov', 'ci publish'), smart)
            const coverageJobs = definedEntries(gha.jobs).flatMap(([id, job]) =>
                job.steps.flatMap(step => step.run?.startsWith(smart ? 'mise exec -- npm start -- cov node' : 'mise exec -- npm start cov node') ? [id] : []))
            assertStructurallySame(coverageJobs, ['cov'])
            assert(has(gha, 'node', 'npm start t'))
            assert(!has(gha, 'node', 'npm run cov'))
            assertEq(has(gha, 'node', 'ci report suite'), smart)
            assert(!has(gha, 'node', 'ci report coverage'))
        }
        assertStructurallySame(generate(false).jobs.cov, generate(true).jobs.cov)
    },
    // A `Cargo.toml` the host will not describe may well be there: the
    // command fails rather than writing a workflow without the Rust jobs.
    unreadableCargoToml: () => {
        const denied = partialRun(nodeCommands)({
            ...virtualOperationMap,
            access: () => state => [state, error(ioError({ code: 'EACCES', message: 'permission denied' }))],
        })
        const [state, result] = denied(emptyState)(main())
        assertEq(exitCode(result), 1)
        assertEq(state.stderr, 'permission denied\n')
        assertEq(Object.keys(state.root).length, 0)
    },
}
