/**
 * @import { Job, Step } from '../common/types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { parse } from '../../rtti/parse/module.f.js'
import { checks, checksSchema, platform, platformSchema, smartJobs } from './module.f.js'
import { uses } from '../common/module.f.js'
import { miseInstall } from '../mise/module.f.js'
import { installNode } from '../node/module.f.js'
import { images, jobTimeout, rust } from '../config/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { compare as irCompare, prepare as irPrepare, writes as irWrites } from '../ir_self_compile/module.f.js'
import { check as miriCheck, flags as miriFlags, install as miriInstall } from '../miri/module.f.js'
import { compare as irWasmCompare, prepare as irWasmPrepare, writes as irWasmWrites } from '../ir_wasm_self_compile/module.f.js'
import { compare as selfCompare, prepare as selfPrepare, writes as selfWrites } from '../self_compile/module.f.js'

/** @type {(steps: readonly Step[], image?: string) => Job} */
const job = (steps, image = 'ubuntu-26.04-arm') => ({
    'runs-on': image,
    'timeout-minutes': jobTimeout,
    steps,
})

/** @type {(steps: readonly Step[], id?: string) => Job} */
const cached = (steps, id = 'node') => {
    const result = entry(smartJobs({ [id]: job(steps) }), id)
    assert(result !== undefined)
    return result
}

/** @type {(source: Job, run: string) => Step} */
const stepWith = (source, run) => {
    const result = source.steps.find(step => step.run === run)
    assert(result !== undefined, run)
    return result
}

const mise = uses('jdx/mise-action')
const fetchCache = /** @type {const} */ ('git fetch --depth 1 origin build-cache:build-cache build-cache:refs/remotes/origin/build-cache')
const nodeVersion = /** @type {const} */ ({ run: 'test "$(mise exec -- node --version)" = "v26.13.0"' })
const tscVersion = /** @type {const} */ ({ run: 'test "$(mise exec -- tsc --version)" = "Version 7.0.2"' })
const install = /** @type {const} */ ({ run: 'mise exec -- npm ci' })
const suite = /** @type {const} */ ({ run: 'mise exec -- node --test --test-concurrency=4 ./fjs/emergent_testing/js-only-parts/*.mjs' })
const compile = /** @type {const} */ ({ run: 'mise exec -- npm start compile' })
const deps = /** @type {const} */ ({ run: 'mise exec -- npm start deps', shell: 'bash', 'continue-on-error': true })
const tsc = /** @type {const} */ ({ run: 'mise exec -- tsc' })
const fjsSuite = /** @type {const} */ ({ run: 'mise exec -- npm start t' })
const pack = /** @type {const} */ ({ run: 'mise exec -- npm pack --pack-destination "$RUNNER_TEMP/consumer"' })
const rustVersion = /** @type {const} */ ({ run: `test "$(mise exec -- rustc --version | cut -d' ' -f1,2)" = "rustc ${rust}"`, shell: 'bash' })
const multilib = /** @type {const} */ ({ run: 'sudo apt-get update && sudo apt-get install -y gcc-multilib libc6-dev-i386', shell: 'bash' })
const spidermonkeyLock = /** @type {const} */ ({ run: 'mise -E spidermonkey lock http:spidermonkey --platform linux-arm64', shell: 'bash' })
const spidermonkeyInstall = /** @type {const} */ ({ run: 'mise -E spidermonkey install --locked http:spidermonkey', shell: 'bash' })
const consumer = /** @type {const} */ ({ run: 'node good.mts', 'working-directory': '${{ runner.temp }}/consumer' })

export const proof = /** @type {const} */ ({
    platform: () => {
        for (const [image, expected] of /** @type {const} */ ([
            ['ubuntu-26.04', { os: 'ubuntu', version: '26.04', architecture: 'x64' }],
            ['ubuntu-26.04-arm', { os: 'ubuntu', version: '26.04', architecture: 'arm64' }],
            ['macos-26', { os: 'macos', version: '26', architecture: 'arm64' }],
            ['macos-26-intel', { os: 'macos', version: '26', architecture: 'x64' }],
            ['windows-11-arm', { os: 'windows', version: '11', architecture: 'arm64' }],
            ['windows-2025', { os: 'windows', version: '2025', architecture: 'x64' }],
        ])) {
            assertStructurallySame(platform(image), expected)
            assertOk(parse(platformSchema)(expected))
        }
    },
    /** Commands and shared prerequisites keep their original execution order. */
    checks: () => {
        const source = job([uses('actions/checkout'), mise, nodeVersion, tscVersion, install, tsc, compile, fjsSuite, pack, consumer])
        const result = checks('node', source)
        assertStructurallySame(result, [
            { id: 'tsc', rung: 'ts', steps: [mise, nodeVersion, tscVersion, install, tsc] },
            { id: 'compile', rung: 'fjs', steps: [mise, nodeVersion, install, compile] },
            { id: 'suite', rung: 'js', steps: [mise, nodeVersion, install, fjsSuite] },
        ])
        assertOk(parse(checksSchema)(result))
    },
    /** Lookup runs once, with read permission, and suppresses partial hits on failure. */
    lookup: () => {
        const sources = /** @type {const} */ ({
            deno: job([mise, suite]),
            node: job([mise, pack]),
            'macos-arm': { ...job([mise, suite]), if: "github.event_name == 'merge_group'", needs: ['prepare'] },
        })
        const jobs = smartJobs(sources)
        const lookup = jobs.lookup
        assert(lookup !== undefined)
        assertEq(lookup['runs-on'], images.ubuntu.arm)
        assertStructurallySame(lookup.permissions, { contents: 'read' })
        assertStructurallySame(lookup.outputs, {
            'hit-deno': "${{ steps.lookup.outcome == 'success' && steps.lookup.outputs.hit-deno }}",
            'hit-node': "${{ steps.lookup.outcome == 'success' && steps.lookup.outputs.hit-node }}",
            'hit-macos-arm': "${{ steps.lookup.outcome == 'success' && steps.lookup.outputs.hit-macos-arm }}",
        })
        assertStructurallySame(lookup.steps, [
            { ...uses('actions/checkout', { 'fetch-depth': '1' }), id: 'checkout', 'continue-on-error': true },
            { ...miseInstall.step, id: 'mise', 'continue-on-error': true },
            { run: fetchCache, 'continue-on-error': true, id: 'fetch' },
            {
                id: 'lookup',
                if: "steps.checkout.outcome == 'success' && steps.mise.outcome == 'success' && steps.fetch.outcome == 'success'",
                run: 'mise exec -- npm start ci lookup',
                shell: 'bash',
                'continue-on-error': true,
            },
        ])
        assertStructurallySame(jobs.deno?.needs, ['lookup'])
        assertEq(jobs.deno?.if, "${{ !cancelled() && (needs.lookup.result != 'success' || needs.lookup.outputs.hit-deno != 'true') }}")
        assertStructurallySame(jobs['macos-arm']?.needs, ['prepare', 'lookup'])
        assertEq(jobs['macos-arm']?.if, "${{ !cancelled() && needs.prepare.result == 'success' && (github.event_name == 'merge_group') && (needs.lookup.result != 'success' || needs.lookup.outputs.hit-macos-arm != 'true') }}")
        assertStructurallySame(jobs.node?.needs, ['lookup'])
        assertEq(jobs.node?.if, "${{ !cancelled() && (needs.lookup.result != 'success' || needs.lookup.outputs.hit-node != 'true') }}")
    },
    /** A producer runs, unchanged and uncached, exactly when a consumer misses. */
    tarballDependency: () => {
        const producer = job([mise, install, pack])
        const jobs = smartJobs({
            node: job([mise, suite]),
            package: { ...job([consumer]), needs: ['pack'] },
        }, { pack: producer })
        assertStructurallySame(Object.keys(jobs), ['lookup', 'node', 'package', 'pack'])
        assertStructurallySame(Object.keys(jobs.lookup?.outputs ?? {}), ['hit-node', 'hit-package'])
        assertEq(jobs.node?.if, "${{ !cancelled() && (needs.lookup.result != 'success' || needs.lookup.outputs.hit-node != 'true') }}")
        assertStructurallySame(jobs.pack, {
            ...producer,
            needs: ['lookup'],
            if: "${{ !cancelled() && (needs.lookup.result != 'success' || needs.lookup.outputs.hit-package != 'true') }}",
        })
        assertStructurallySame(jobs.package?.needs, ['pack', 'lookup'])
        assertEq(jobs.package?.if, "${{ !cancelled() && needs.pack.result == 'success' && (needs.lookup.result != 'success' || needs.lookup.outputs.hit-package != 'true') }}")
    },
    /** Coverage and consumer checks finish before either job touches its success record. */
    wholeJobReports: () => {
        const coverage = /** @type {const} */ ([uses('actions/checkout'), mise, install, { run: 'mise exec -- npm start cov node' }])
        const validation = /** @type {const} */ ([installNode({ 'package-manager-cache': 'false' }), consumer])
        const jobs = smartJobs({
            cov: job(coverage),
            package: { ...job(validation), needs: ['node'] },
            node: job([mise, pack]),
        })
        for (const [id, original, cli] of /** @type {const} */ ([
            ['cov', coverage, 'mise exec -- npm start ci'],
            ['package', validation, 'npm start ci'],
        ])) {
            const result = entry(jobs, id)
            assert(result !== undefined)
            assertStructurallySame(result.permissions, { contents: 'write' })
            assertStructurallySame(result.steps.slice(0, original.length), original)
            const tail = result.steps.slice(original.length)
            assert(tail.every(step => step['continue-on-error'] === true))
            assert(tail.every(step => step['working-directory'] === undefined))
            const success = /** @type {const} */ ("success() && github.actor != 'dependabot[bot]' && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)")
            const ready = id === 'package' ? `${success} && steps.checkout.outcome == 'success'` : success
            assertStructurallySame(tail.slice(0, -2), id === 'package' ? [
                { ...uses('actions/checkout', { 'fetch-depth': '1' }), id: 'checkout', if: success, 'continue-on-error': true },
                { run: fetchCache, 'continue-on-error': true, if: ready },
            ] : [])
            const recorded = stepWith(result, `${cli} report job`)
            assertEq(tail.at(-2), recorded)
            assertEq(tail.at(-1)?.run, `${cli} publish`)
            assertEq(recorded.if, ready)
            assertEq(tail.at(-1)?.if, ready)
            assertEq(recorded.env?.GIT_AUTHOR_NAME, 'github-actions[bot]')
            assertEq(tail.at(-1)?.env?.GIT_COMMITTER_NAME, 'github-actions[bot]')
        }
    },
    /** mise supplies Node before init and cache hits skip check prerequisites. */
    bootstrap: () => {
        const source = cached([mise, installNode(), uses('actions/checkout'), nodeVersion, install, suite], 'ubuntu-intel')
        assertStructurallySame(source.permissions, { contents: 'write' })
        assertStructurallySame(source.steps[0], uses('actions/checkout', { 'fetch-depth': '1' }))
        assertStructurallySame(source.steps[1], mise)
        assertEq(source.steps.filter(step => step.uses?.startsWith('actions/setup-node@')).length, 0)
        assertEq(source.steps.find(step => step.id === 'init')?.run, 'mise exec -- npm start ci init')
        assertEq(source.steps.find(step => step.uses === mise.uses)?.if, undefined)
        assert(source.steps.indexOf(mise) < source.steps.findIndex(step => step.id === 'init'))
        assertEq(stepWith(source, install.run).if, "steps.init.outputs.hit-suite != 'true'")
        assertEq(stepWith(source, suite.run).if, "steps.init.outputs.hit-suite != 'true'")
        assertEq(stepWith(source, 'mise exec -- npm start ci report suite').if, "steps.init.outcome == 'success' && steps.init.outputs.hit-suite != 'true'")
        assertEq(stepWith(source, fetchCache)['continue-on-error'], true)
        const publish = stepWith(source, 'mise exec -- npm start ci publish')
        assertEq(publish['continue-on-error'], true)
        const allowed = /** @type {const} */ ("github.actor != 'dependabot[bot]' && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)")
        assertEq(publish.if, `(success() || steps.init.outcome == 'success') && ${allowed}`)
        assertStructurallySame(publish.env, {
            GIT_AUTHOR_NAME: 'github-actions[bot]',
            GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
            GIT_COMMITTER_NAME: 'github-actions[bot]',
            GIT_COMMITTER_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
        })
        const report = stepWith(source, 'mise exec -- npm start ci report job')
        assertEq(report.if, `success() && ${allowed}`)
        assertEq(report['continue-on-error'], true)
        assertStructurallySame(report.env, stepWith(source, 'mise exec -- npm start ci report suite').env)
        assertEq(source.steps.at(-2), report)
        assertEq(source.steps.at(-1), publish)
    },
    /** A cache failure leaves the remaining checks strict and able to run. */
    cacheFailuresDoNotStopChecks: () => {
        const source = cached([{ run: 'cargo test' }, suite], 'ubuntu-intel')
        const rust = stepWith(source, 'cargo test')
        const report = stepWith(source, 'mise exec -- npm start ci report rust')
        const next = stepWith(source, suite.run)
        const bootstrap = stepWith(source, 'mise exec -- npm start ci init')
        assertEq(bootstrap['continue-on-error'], true)
        assertEq(report['continue-on-error'], true)
        assertStructurallySame(report.env, {
            GIT_AUTHOR_NAME: 'github-actions[bot]',
            GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com',
        })
        assert(source.steps.indexOf(rust) < source.steps.indexOf(report))
        assert(source.steps.indexOf(report) < source.steps.indexOf(next))
        assertEq(rust['continue-on-error'], undefined)
        assertEq(next['continue-on-error'], undefined)
        assertEq(next.if, "steps.init.outputs.hit-suite != 'true'")
        assert(source.steps.every(step => !step.run?.startsWith('git config user.')))
        assert(source.steps.filter(step => step.run?.startsWith('mise exec -- npm start ci report '))
            .every(step => step['continue-on-error'] === true))
    },
    /** A partial hit cannot skip npm ci when another dependent check misses. */
    sharedInstall: () => {
        const source = cached([mise, install, tscVersion, tsc, compile, fjsSuite])
        const gate = /** @type {const} */ ("steps.init.outputs.hit-tsc != 'true' || steps.init.outputs.hit-compile != 'true' || steps.init.outputs.hit-suite != 'true'")
        assertEq(stepWith(source, install.run).if, gate)
        assertEq(stepWith(source, tscVersion.run).if, "steps.init.outputs.hit-tsc != 'true'")
        assertEq(source.steps.find(step => step.id === 'init')?.env, undefined)
    },
    /** No step of the source job outlives its checks: dependencies and the compiler pin wait for a miss. */
    prerequisitesFollowTheirChecks: () => {
        const source = cached([mise, nodeVersion, tscVersion, install, tsc, compile, fjsSuite])
        const miss = /** @type {(id: string) => string} */ (id => `steps.init.outputs.hit-${id} != 'true'`)
        const all = ['tsc', 'compile', 'suite'].map(miss).join(' || ')
        for (const [run, condition] of /** @type {const} */ ([
            [nodeVersion.run, all], [install.run, all], [tscVersion.run, miss('tsc')],
            [tsc.run, miss('tsc')], [compile.run, miss('compile')], [fjsSuite.run, miss('suite')],
        ])) {
            assertEq(stepWith(source, run).if, condition)
        }
        assert(!source.steps.some(step => step.if?.includes('hit-package') === true))
    },
    dependencyAstCheckStaysUncached: () => {
        const steps = /** @type {const} */ ([mise, nodeVersion, suite, deps])
        const source = cached(steps)
        const check = stepWith(source, deps.run)
        assertEq(check.if, undefined)
        assertEq(check['continue-on-error'], true)
        assertEq(check['working-directory'], undefined)
        assertEq(stepWith(source, nodeVersion.run).if, undefined)
        assertEq(stepWith(source, suite.run).if, "steps.init.outputs.hit-suite != 'true'")
        assertStructurallySame(checks('node', job(steps)), checks('node', job([mise, nodeVersion, suite])))
        assertStructurallySame(source.steps.filter(step => step.run?.startsWith('mise exec -- npm start ci report ')).map(step => step.run), [
            'mise exec -- npm start ci report suite',
            'mise exec -- npm start ci report job',
        ])
    },
    /** Uncached generator and injected demo work still gets its mise environment. */
    uncachedShell: () => {
        const source = cached([
            mise, nodeVersion, suite,
            { run: 'mise exec -- npm run gen' },
            { run: 'mise -E spidermonkey exec -- custom-generator' },
            { run: 'mise exec -- bash -e -c "$FJS_CI_RUN"', env: { FJS_CI_RUN: 'sh ./nanvm/demos/gen.build.sh' } },
            { run: 'git add -A && git diff --cached --exit-code' },
        ])
        assertEq(source.steps.find(step => step.uses === mise.uses)?.if, undefined)
        assertEq(stepWith(source, nodeVersion.run).if, undefined)
        assertEq(stepWith(source, 'mise exec -- npm run gen').if, undefined)
        assertEq(stepWith(source, 'mise -E spidermonkey exec -- custom-generator').if, undefined)
        assertEq(stepWith(source, 'git add -A && git diff --cached --exit-code').if, undefined)
        assertEq(source.steps.filter(step => step.run?.startsWith('mise exec -- npm start ci report ')).length, 2)
        assertEq(source.steps.at(-3)?.run, 'git add -A && git diff --cached --exit-code')
        assertEq(source.steps.at(-2)?.run, 'mise exec -- npm start ci report job')
    },
    /** Rust and SpiderMonkey never inherit the JavaScript suite's success. */
    independentChecks: () => {
        const rustToolchain = uses('dtolnay/rust-toolchain', { components: 'rustfmt,clippy' })
        const source = cached([
            mise, rustToolchain, rustVersion, multilib, spidermonkeyLock, spidermonkeyInstall, nodeVersion,
            { run: 'test "$(mise exec -- wasmtime --version)" = "wasmtime 50.0.2"' },
            { run: 'test "$(mise exec -- wasmer --version)" = "wasmer 7.5.0"' },
            { run: 'test "$(mise -E spidermonkey exec -- js --version)" = "JavaScript-C153.8.0"' },
            install, { run: 'cargo test' }, { run: 'cargo clippy -- -D warnings' },
            suite, { run: 'node --test --test-concurrency=4 ./fjs/emergent_testing/js-only-parts/*.mjs' },
            { run: 'mise -E spidermonkey exec -- npm run sm c' }, { run: 'mise -E spidermonkey exec -- npm run sm t' },
        ], 'ubuntu-arm')
        assertEq(stepWith(source, rustVersion.run).if, "steps.init.outputs.hit-rust != 'true'")
        assertEq(stepWith(source, multilib.run).if, "steps.init.outputs.hit-rust != 'true'")
        assertEq(stepWith(source, spidermonkeyLock.run).if, "steps.init.outputs.hit-spidermonkey-compile != 'true' || steps.init.outputs.hit-spidermonkey-suite != 'true'")
        assertEq(stepWith(source, spidermonkeyInstall.run).if, "steps.init.outputs.hit-spidermonkey-compile != 'true' || steps.init.outputs.hit-spidermonkey-suite != 'true'")
        assertEq(source.steps.find(step => step.uses === rustToolchain.uses)?.if, "steps.init.outputs.hit-rust != 'true'")
        assertEq(stepWith(source, 'cargo test').if, "steps.init.outputs.hit-rust != 'true'")
        assertEq(stepWith(source, 'mise -E spidermonkey exec -- npm run sm c').if, "steps.init.outputs.hit-spidermonkey-compile != 'true'")
        assertEq(stepWith(source, 'mise -E spidermonkey exec -- npm run sm t').if, "steps.init.outputs.hit-spidermonkey-suite != 'true'")
        assertEq(stepWith(source, install.run).if, "steps.init.outputs.hit-suite != 'true'")
        assertEq(stepWith(source, 'node --test --test-concurrency=4 ./fjs/emergent_testing/js-only-parts/*.mjs').if, "steps.init.outputs.hit-suite != 'true'")
        assertEq(source.steps.filter(step => step.run === 'mise exec -- npm start ci report suite').length, 1)
    },
    // The self-compile check is its own check, named by its terminal
    // comparison: the directory and the two writes run only for it, over the
    // inputs a compile reads, and it is reported once.
    selfCompile: () => {
        /** @type {readonly string[]} */
        const steps = [selfPrepare, ...selfWrites.map(write => `mise exec -- ${write}`), selfCompare]
        const source = cached([mise, nodeVersion, install, compile, ...steps.map(run => ({ run }))])
        for (const run of steps) {
            assertEq(stepWith(source, run).if, "steps.init.outputs.hit-self-compile != 'true'")
        }
        assertEq(stepWith(source, compile.run).if, "steps.init.outputs.hit-compile != 'true'")
        assertEq(stepWith(source, install.run).if, "steps.init.outputs.hit-compile != 'true' || steps.init.outputs.hit-self-compile != 'true'")
        assertEq(source.steps.filter(step => step.run === 'mise exec -- npm start ci report self-compile').length, 1)
        assertStructurallySame(checks('node', job([mise, ...steps.map(run => ({ run }))])).map(({ id, rung }) => [id, rung]), [['self-compile', 'fjs']])
        // In a job of its own it is the only check: the environment, the
        // Node pin and the dependencies run for it alone, as its steps do.
        const alone = cached([mise, nodeVersion, install, ...steps.map(run => ({ run }))], 'self-compile')
        for (const run of [nodeVersion.run, install.run, ...steps]) {
            assertEq(stepWith(alone, run).if, "steps.init.outputs.hit-self-compile != 'true'")
        }
        assertEq(alone.steps.filter(step => step.run === 'mise exec -- npm start ci report self-compile').length, 1)
        assertStructurallySame(checks('self-compile', job([mise, nodeVersion, install, ...steps.map(run => ({ run }))])).map(({ id, rung, steps: needed }) => [id, rung, needed.length]),
            [['self-compile', 'fjs', 7]])
    },
    // The IR's self-compile checks, named the same way. They read the
    // commands that run the IR's compiler, host modules, so their inputs are
    // those of the JavaScript rung.
    irSelfCompile: () => {
        /** @type {readonly (readonly [id: string, steps: readonly string[]])[]} */
        const all = [
            ['ir-self-compile', [irPrepare, ...irWrites.map(write => `mise exec -- ${write}`), irCompare]],
            ['ir-wasm-self-compile', [irWasmPrepare, ...irWasmWrites.map(write => `mise exec -- ${write}`), irWasmCompare]],
        ]
        for (const [name, steps] of all) {
            const source = cached([mise, nodeVersion, ...steps.map(run => ({ run }))], name)
            for (const run of [nodeVersion.run, ...steps]) {
                assertEq(stepWith(source, run).if, `steps.init.outputs.hit-${name} != 'true'`)
            }
            assertEq(source.steps.filter(step => step.run === `mise exec -- npm start ci report ${name}`).length, 1)
            assertStructurallySame(checks(name, job([mise, nodeVersion, ...steps.map(run => ({ run }))])).map(({ id, rung, steps: needed }) => [id, rung, needed.length]),
                [[name, 'js', 2 + steps.length]])
        }
    },
    // The Miri check is a Rust check in a job of its own: the nightly it
    // installs runs for it alone, and so does everything else of the job.
    miri: () => {
        const install = /** @type {const} */ ({ run: `mise exec -- ${miriInstall}`, shell: 'bash' })
        const test = /** @type {const} */ ({ run: `mise exec -- ${miriCheck}`, shell: 'bash', env: { MIRIFLAGS: miriFlags } })
        const source = cached([mise, nodeVersion, install, test], 'miri')
        for (const run of [nodeVersion.run, install.run, test.run]) {
            assertEq(stepWith(source, run).if, "steps.init.outputs.hit-rust != 'true'")
        }
        assertStructurallySame(stepWith(source, test.run).env, test.env)
        assertEq(source.steps.filter(step => step.run === 'mise exec -- npm start ci report rust').length, 1)
        assertStructurallySame(checks('miri', job([mise, nodeVersion, install, test])).map(({ id, rung, steps: needed }) => [id, rung, needed.length]),
            [['rust', 'rust', 4]])
    },
    /** Each alternative engine groups its install, pin verification and tests. */
    engines: () => {
        for (const id of ['deno', 'bun']) {
            const source = cached([mise, uses('actions/checkout'), { run: `${id} install` }, { run: `${id} test` }], id)
            assertEq(stepWith(source, `${id} install`).if, "steps.init.outputs.hit-suite != 'true'")
            assertEq(source.steps.filter(step => step.run === 'mise exec -- npm start ci report suite').length, 1)
        }
    },
    /** Unclassified work is reusable only through a whole-job hit. */
    unknown: () => {
        const source = cached([{ run: 'custom-command' }, {}])
        assertEq(stepWith(source, 'custom-command').if, undefined)
        assertStructurallySame(source.steps.filter(step => step.run?.startsWith('mise exec -- npm start ci report ')).map(step => step.run), [
            'mise exec -- npm start ci report job',
        ])
        assertStructurallySame(checks('empty', job([])), [])
        assertStructurallySame(smartJobs({}), {})
    },
})
