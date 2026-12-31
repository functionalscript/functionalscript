/**
 * @import { Dir } from '../../effects/node/virtual/types.ts'
 * @import { NodeOp } from '../../effects/node/types.ts'
 * @import { Effect } from '../../effects/types.ts'
 */

import { main, packageConsumer, packageNodes, websiteJob, repositoryWorkflow, websiteWorkflow, websitePath, personalNotesPath, personalNotesWorkflow, personalNotesJob } from './module.f.js'
import { ciWorkflow, main as builtIn } from '../module.f.js'
import { compare as irCompare, irSelfCompileJob, irSelfCompileJobId, prepare as irPrepare, writes as irWrites } from '../ir_self_compile/module.f.js'
import { check as miriCheck, flags as miriFlags, install as miriInstall, miriJob, miriJobId } from '../miri/module.f.js'
import { compare as irWasmCompare, irWasmSelfCompileJob, irWasmSelfCompileJobId, prepare as irWasmPrepare, writes as irWasmWrites } from '../ir_wasm_self_compile/module.f.js'
import { compare, prepare, selfCompileJob, selfCompileJobId, writes } from '../self_compile/module.f.js'
import { jobTimeout, selfCompileTimeout } from '../config/module.f.js'
import { exitCode } from '../../effects/node/module.f.js'
import { packJobId } from '../node/module.f.js'
import { virtualAt } from '../../effects/node/virtual/module.f.js'
import { utf8ToString } from '../../text/utf8/module.f.js'
import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../asserts/module.f.js'
import { parse as jsonParse, toJson } from '../../media/json/module.f.js'
import { unwrap } from '../../types/result/module.f.js'
import { parseGitHubAction } from '../common/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'

/**
 * The `gen.ci.yml` a program writes over an empty project — no `Cargo.toml`, no
 * `package.json`, not even the workflows directory: the generator creates it.
 *
 * @type {(program: Effect<NodeOp, 0, number>, filename?: string) => string}
 */
const workflowOf = (program, filename = 'gen.ci.yml') => {
    /** @type {Dir} */
    const root = {}
    const [state, code] = virtualAt(root)(program)
    assertEq(exitCode(code), 0, state.stderr)
    const github = state.root['.github']
    assert(typeof github === 'object' && !(github instanceof Array), github)
    const workflows = github['workflows']
    assert(typeof workflows === 'object' && !(workflows instanceof Array), workflows)
    const file = entry(workflows, filename)
    assert(file instanceof Array && file.length !== 0, file)
    return utf8ToString(file[0])
}

export const proof = {
    personalNotes: () => {
        const generated = unwrap(parseGitHubAction(unwrap(jsonParse(workflowOf(main(), 'gen.personal-notes.yml')))))
        assertEq(personalNotesPath, '.github/workflows/gen.personal-notes.yml')
        assertStructurallySame(generated, personalNotesWorkflow)
        // The base branch's workflow, never the pull request's.
        assertStructurallySame(generated.on, { pull_request_target: { types: ['opened', 'synchronize', 'reopened', 'edited'] } })
        const steps = generated.jobs.approve?.steps ?? []
        assertStructurallySame(steps, personalNotesJob.steps)
        // The checkout names no ref, so it is the base branch's.
        assertStructurallySame(entry(assertNotNullish(steps[0]), 'with'), { 'persist-credentials': 'false' })
        assertEq(steps[2]?.run, 'node ./fjs/ci/personal-notes/main.mjs')
        assertStructurallySame(generated.jobs.approve?.permissions, { contents: 'read', 'pull-requests': 'write' })
    },
    sharedChecks: () => {
        const generated = unwrap(parseGitHubAction(unwrap(jsonParse(workflowOf(main())))))
        assertStructurallySame(generated, repositoryWorkflow)
        const checks = ciWorkflow({ nodeExtra: () => [], sourceJobs: { [selfCompileJobId]: selfCompileJob, [irSelfCompileJobId]: irSelfCompileJob, [irWasmSelfCompileJobId]: irWasmSelfCompileJob, [miriJobId]: miriJob }, packageConsumer, packageNodes, smart: true })(true)
        assertStructurallySame({ ...generated, jobs: checks.jobs }, checks)
        assertStructurallySame(Object.keys(generated.jobs), Object.keys(checks.jobs))
        for (const id of Object.keys(checks.jobs)) {
            const job = assertNotNullish(entry(generated.jobs, id))
            const original = assertNotNullish(entry(checks.jobs, id))
            assertEq(original.environment, undefined)
            const environment = id === 'lookup'
                ? "${{ github.event_name == 'pull_request' && 'ci-approval' || 'ci-automatic' }}"
                : "${{ github.event_name == 'pull_request' && needs.lookup.result != 'success' && 'ci-approval' || 'ci-automatic' }}"
            assertStructurallySame(job, { ...original, environment })
            if (id !== 'lookup') {
                assert(job.needs?.includes('lookup') === true)
            }
        }
        // A job of its own writes the compiler twice and compares the
        // writes, as one cached check, with a limit of its own; the
        // canonical source job has none of it and keeps the general limit.
        const self = assertNotNullish(generated.jobs['self-compile'])
        const steps = self.steps
        const runs = steps.map(step => step.run ?? '')
        const at = runs.indexOf(`mise exec -- ${writes[0]}`)
        assertStructurallySame(runs.slice(at - 1, at + 4), [prepare, `mise exec -- ${writes[0]}`, `mise exec -- ${writes[1]}`, compare, 'mise exec -- npm start ci report self-compile'])
        assert(runs.indexOf('mise exec -- npm ci') < at)
        const gate = "steps.init.outputs.hit-self-compile != 'true'"
        assert(steps.slice(at - 1, at + 3).every(step => step.if === gate))
        // nothing of the job runs for another check, a platform's Rust pin included
        assert(steps.slice(0, -3).every(step => step.if === undefined || step.if === gate))
        assertEq(steps.at(-3)?.if, `steps.init.outcome == 'success' && ${gate}`)
        assertEq(self['timeout-minutes'], selfCompileTimeout)
        assertEq(self['runs-on'], generated.jobs.node?.['runs-on'])
        const node = assertNotNullish(generated.jobs.node)
        assert(!node.steps.some(step => step.run?.includes('first.f.js') === true || step.run?.includes('self-compile') === true))
        assertEq(node['timeout-minutes'], jobTimeout)
        // The IR's compiler has two jobs of its own too, through C and
        // through WebAssembly: each one cached check, no dependencies to
        // install, and the limit of every job.
        /** @type {readonly (readonly [id: string, prepare: string, writes: readonly string[], compare: string])[]} */
        const irJobs = [
            [irSelfCompileJobId, irPrepare, irWrites, irCompare],
            [irWasmSelfCompileJobId, irWasmPrepare, irWasmWrites, irWasmCompare],
        ]
        for (const [id, first, work, last] of irJobs) {
            const ir = assertNotNullish(entry(generated.jobs, id))
            const irRuns = ir.steps.map(step => step.run ?? '')
            const irAt = irRuns.indexOf(first)
            /** @type {readonly string[]} */
            const irSteps = [first, ...work.map(write => `mise exec -- ${write}`), last]
            const irEnd = irAt + irSteps.length
            assertStructurallySame(irRuns.slice(irAt, irEnd + 1), [...irSteps, `mise exec -- npm start ci report ${id}`])
            assert(ir.steps.slice(irAt, irEnd).every(step => step.if === `steps.init.outputs.hit-${id} != 'true'`))
            assertEq(ir['timeout-minutes'], jobTimeout)
            assertEq(ir['runs-on'], generated.jobs.node?.['runs-on'])
        }
        // Miri has a job of its own as well: the nightly and the interpreted
        // tests are one cached Rust check, reported once.
        const miri = assertNotNullish(generated.jobs.miri)
        const miriRuns = miri.steps.map(step => step.run ?? '')
        const miriAt = miriRuns.indexOf(`mise exec -- ${miriInstall}`)
        assertStructurallySame(miriRuns.slice(miriAt, miriAt + 3), [`mise exec -- ${miriInstall}`, `mise exec -- ${miriCheck}`, 'mise exec -- npm start ci report rust'])
        assert(miri.steps.slice(miriAt, miriAt + 2).every(step => step.if === "steps.init.outputs.hit-rust != 'true'"))
        assertStructurallySame(miri.steps.at(miriAt + 1)?.env, { MIRIFLAGS: miriFlags })
        assertEq(miri['timeout-minutes'], jobTimeout)
        assertEq(miri['runs-on'], generated.jobs.node?.['runs-on'])
        assertEq(Object.keys(generated.jobs).length, 18)
        // every job but the lookup and the uncached tarball producer
        const ids = Object.keys(generated.jobs).filter(id => id !== 'lookup' && id !== packJobId)
        assertStructurallySame(Object.keys(generated.jobs.lookup?.outputs ?? {}), ids.map(id => `hit-${id}`))
        for (const id of ids) {
            const job = assertNotNullish(entry(generated.jobs, id))
            assertStructurallySame(job.needs, id === 'package' ? [packJobId, 'lookup'] : ['lookup'])
            assert(job.if?.includes(`needs.lookup.outputs.hit-${id} != 'true'`) === true)
            const cli = id === 'package' ? 'npm start ci' : 'mise exec -- npm start ci'
            assertEq(job.steps.at(-2)?.run, `${cli} report job`)
            assertEq(job.steps.at(-1)?.run, `${cli} publish`)
        }
        assertStructurallySame(generated.on, { pull_request: {}, merge_group: {} })
        const [state] = virtualAt({})(main())
        const github = state.root['.github']
        assert(typeof github === 'object' && !(github instanceof Array))
        const workflows = github.workflows
        assert(typeof workflows === 'object' && !(workflows instanceof Array))
        assertStructurallySame(Object.keys(workflows), ['gen.ci.yml', 'gen.npm-publish.yml', 'gen.website.yml', 'gen.personal-notes.yml'])
    },
    websiteBuild: () => {
        const generated = unwrap(parseGitHubAction(unwrap(jsonParse(workflowOf(main(), 'gen.website.yml')))))
        assertEq(websitePath, '.github/workflows/gen.website.yml')
        assertStructurallySame(generated, websiteWorkflow)
        assertStructurallySame(generated.jobs.website, websiteJob)
        assertEq(Object.keys(generated.jobs).length, 1)
        assertStructurallySame(generated.jobs.website?.steps[12], {
            if: "github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name != github.repository",
            run: 'mise exec -- node ./fjs/website/deploy-production-site.mjs --dry-run',
            shell: 'bash',
        })
        assertStructurallySame(generated.jobs.website?.steps[13], {
            if: "github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository",
            run: 'mise exec -- node ./fjs/website/deploy-production-site.mjs --preview',
            shell: 'bash',
            env: {
                CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
                WORKERS_CI_BRANCH: 'pr-${{ github.event.pull_request.number }}',
                WEBSITE_PREVIEW_URL: '${{ steps.website_preview.outputs.url }}',
                GITHUB_TOKEN: '${{ secrets.GITHUB_TOKEN }}',
            },
        })
        assertStructurallySame(generated.jobs.website?.steps[14], {
            if: "github.event_name == 'push' && github.ref == 'refs/heads/main'",
            run: 'mise exec -- node ./fjs/website/deploy-production-site.mjs',
            shell: 'bash',
            env: {
                CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
            },
        })
        assertStructurallySame(generated.on, { pull_request: {}, push: { branches: ['main'] } })
        assert(!workflowOf(main()).includes('sh ./nanvm/demos/gen.build.sh'))
        assertStructurallySame(websiteJob.permissions, { contents: 'read', 'pull-requests': 'write' })
        assertEq(generated.jobs.website?.needs, undefined)
        assertEq(generated.jobs.website?.if, undefined)
        assertStructurallySame(websiteJob.steps.slice(2, 10).map(step => step.run), [
            'mise exec -- npm ci',
            'mise exec -- sh ./nanvm/demos/gen.build.sh',
            'mise exec -- npm run rustdoc-bars',
            'mise exec -- cargo doc --no-deps --workspace',
            'mise exec -- npm run website',
            'mise exec -- node ./fjs/website/cards.mjs',
            'mise exec -- npm run production-site',
            'mise exec -- node ./fjs/website/cards.mjs _production-site',
        ])
        assertEq(entry(assertNotNullish(websiteJob.steps[1]), 'with')?.install_args, '--locked')
        assertEq(websiteJob.steps[5]?.env?.RUSTDOCFLAGS, '--html-in-header ${{ github.workspace }}/_rustdoc-head.html --html-before-content ${{ github.workspace }}/_rustdoc-header.html --html-after-content ${{ github.workspace }}/_rustdoc-footer.html --extend-css ${{ github.workspace }}/_rustdoc.css')
        assertStructurallySame(websiteJob.steps[6]?.env, {
            WORKERS_CI_COMMIT_SHA: '${{ github.sha }}',
            WORKERS_CI_BRANCH: '${{ github.head_ref || github.ref_name }}',
        })
        assertStructurallySame(websiteJob.steps[4]?.env, websiteJob.steps[6]?.env)
        // The production site is built from the same metadata, not the
        // upload's `pr-<number>` alias, and the PR's number, which names
        // the preview its pages give as their URL.
        assertStructurallySame(websiteJob.steps[8]?.env, {
            ...websiteJob.steps[6]?.env,
            PULL_REQUEST_NUMBER: '${{ github.event.pull_request.number }}',
        })
        assert(websiteJob.steps.slice(0, 10).every(step => step.if === undefined && !toJson(step).includes('secrets.')))
        assert(!workflowOf(builtIn()).includes('sh ./nanvm/demos/gen.build.sh'))
    },
    production: () => {
        const generated = unwrap(parseGitHubAction(unwrap(jsonParse(workflowOf(main(), 'gen.website.yml')))))
        assertStructurallySame(generated.concurrency, {
            group: '${{ github.workflow }}-${{ github.ref }}',
            'cancel-in-progress': "${{ github.event_name != 'push' }}",
        })
        const production = generated.jobs.website?.steps[11]
        assertEq(production?.if, "github.event_name == 'push' && github.ref == 'refs/heads/main'")
        assertEq(production?.run, 'mise exec -- node ./fjs/website/github-deploy.mjs production')
        assertStructurallySame(production?.env, { CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}' })
    },
    deploymentGates: () => {
        const preview = websiteJob.steps[10]
        assertEq(preview?.if, "github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository")
        assertEq(preview?.run, 'mise exec -- node ./fjs/website/github-deploy.mjs preview')
        assertEq(entry(assertNotNullish(preview), 'id'), 'website_preview')
        assertEq(websiteJob.steps.length, 15)
        assertStructurallySame(preview?.env, {
            CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
            WORKERS_CI_BRANCH: '${{ github.head_ref }}',
        })
        const generic = unwrap(parseGitHubAction(unwrap(jsonParse(workflowOf(builtIn())))))
        assertEq(entry(generic.on, 'push'), undefined)
    },
    // The consumer reaches the workflow, and the built-in command — the one
    // any project runs — carries none: that is the difference between the two
    // entry points, and the reason this module exists.
    namesTheConsumerTheBuiltInDoesNot: () => {
        const own = workflowOf(main())
        assert(own.includes(`packed/${packageConsumer.module}`), 'expected the consumer module imported')
        assert(own.includes(' good.mts'), 'expected the consumer steps')
        assert(own.includes('jdx/mise-action@'), 'expected repository mise setup')
        assert(!own.includes('cachix/install-nix-action@'), 'unexpected Nix in repository CI')
        const generic = workflowOf(builtIn())
        assert(!generic.includes(' good.mts'), 'expected no consumer step from the built-in command')
        // Nor does it gate a job on the merge queue: a project without one
        // would never run that job.
        assert(!generic.includes('merge_group\'"'), 'expected no merge-queue-only job from the built-in command')
    },
}
