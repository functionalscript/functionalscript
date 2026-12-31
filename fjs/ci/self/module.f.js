/**
 * This repository's own CI generation: `ci` with what only this repository
 * can name. `npm run gen` runs it, through `fjs/dev/gen`, where the built-in
 * `fjs ci` — `../module.f.js`'s `main` — stays the generator any project
 * gets, since that command cannot know what another package publishes.
 *
 * @module
 *
 * @import { NodeOp } from '../../effects/node/types.ts'
 * @import { Effect } from '../../effects/types.ts'
 * @import { PackageConsumer, PackageNodes, Setup } from '../types.ts'
 * @import { Job, GitHubAction } from '../common/types.ts'
 */

import { ciWorkflow, ciJobs, writeCi, writeWorkflows } from '../module.f.js'
import { uses, _workflowsDirectory } from '../common/module.f.js'
import { irSelfCompileJob, irSelfCompileJobId } from '../ir_self_compile/module.f.js'
import { miriJob, miriJobId } from '../miri/module.f.js'
import { irWasmSelfCompileJob, irWasmSelfCompileJobId } from '../ir_wasm_self_compile/module.f.js'
import { selfCompileJob, selfCompileJobId } from '../self_compile/module.f.js'
import { definedEntries } from '../../types/object/module.f.js'
import { step } from '../../effects/module.f.js'
import { exitStep } from '../../effects/node/module.f.js'
import { consumerNodes, images, jobTimeout } from '../config/module.f.js'
import { miseDevelop, miseInstall } from '../mise/module.f.js'
import { installNode } from '../node/module.f.js'
import { buildScriptPath } from '../../nanvm/demos/module.f.js'
import { productionSiteDir } from '../../dev/module.f.js'
import { rustdocHeadPath, rustdocHeaderPath, rustdocFooterPath, rustdocStylesheetPath } from '../../website/cargo-doc/module.f.js'

/** Branch and commit metadata shared by the Rustdoc bars and website pages. */
const buildMetadata = /** @type {const} */ ({
    WORKERS_CI_COMMIT_SHA: '${{ github.sha }}',
    WORKERS_CI_BRANCH: '${{ github.head_ref || github.ref_name }}',
})

/**
 * Website assets are built once, independently of the platform matrix. This
 * job runs on pull requests, including drafts and forks, and pushes to main.
 * Same-repository pull requests upload
 * a preview; main pushes deploy production.
 * It runs independently of the test jobs
 * and always builds rather than consulting the check cache,
 * and keeps deployment credentials confined to upload steps.
 * Mise installs the committed lock,
 * including the Rust WASM target; the Cloudflare installer is not needed.
 * @type {Job}
 */
export const websiteJob = {
    'runs-on': images.ubuntu.intel,
    'timeout-minutes': jobTimeout,
    permissions: { contents: 'read', 'pull-requests': 'write' },
    steps: [
        uses('actions/checkout'),
        miseInstall.step,
        { run: miseDevelop('npm ci'), shell: 'bash' },
        { run: miseDevelop(`sh ./${buildScriptPath}`), shell: 'bash' },
        { run: miseDevelop('npm run rustdoc-bars'), shell: 'bash', env: buildMetadata },
        {
            run: miseDevelop('cargo doc --no-deps --workspace'),
            shell: 'bash',
            env: {
                RUSTDOCFLAGS: `--html-in-header ${'${{ github.workspace }}'}/${rustdocHeadPath} --html-before-content ${'${{ github.workspace }}'}/${rustdocHeaderPath} --html-after-content ${'${{ github.workspace }}'}/${rustdocFooterPath} --extend-css ${'${{ github.workspace }}'}/${rustdocStylesheetPath}`,
            },
        },
        {
            run: miseDevelop('npm run website'),
            shell: 'bash',
            env: buildMetadata,
        },
        // The card images the pages name, screenshot by the runner's Chrome.
        { run: miseDevelop('node ./fjs/website/cards.mjs'), shell: 'bash' },
        // The production site, built from the same metadata, so a preview's
        // pages name the PR's branch rather than the upload's alias, and the
        // PR's number, so its pages give the preview's URL.
        {
            run: miseDevelop('npm run production-site'),
            shell: 'bash',
            env: { ...buildMetadata, PULL_REQUEST_NUMBER: '${{ github.event.pull_request.number }}' },
        },
        // The production site's card images, as the dev site's.
        { run: miseDevelop(`node ./fjs/website/cards.mjs ${productionSiteDir}`), shell: 'bash' },
        {
            id: 'website_preview',
            if: "github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository",
            run: miseDevelop('node ./fjs/website/github-deploy.mjs preview'),
            shell: 'bash',
            env: {
                CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
                WORKERS_CI_BRANCH: '${{ github.head_ref }}',
            },
        },
        {
            if: "github.event_name == 'push' && github.ref == 'refs/heads/main'",
            run: miseDevelop('node ./fjs/website/github-deploy.mjs production'),
            shell: 'bash',
            env: { CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}' },
        },
        {
            if: "github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name != github.repository",
            run: miseDevelop('node ./fjs/website/deploy-production-site.mjs --dry-run'),
            shell: 'bash',
        },
        {
            if: "github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository",
            run: miseDevelop('node ./fjs/website/deploy-production-site.mjs --preview'),
            shell: 'bash',
            env: {
                CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
                WORKERS_CI_BRANCH: 'pr-${{ github.event.pull_request.number }}',
                WEBSITE_PREVIEW_URL: '${{ steps.website_preview.outputs.url }}',
                GITHUB_TOKEN: '${{ secrets.GITHUB_TOKEN }}',
            },
        },
        {
            if: "github.event_name == 'push' && github.ref == 'refs/heads/main'",
            run: miseDevelop('node ./fjs/website/deploy-production-site.mjs'),
            shell: 'bash',
            env: {
                CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
            },
        },
    ],
}

/**
 * What the packed-package check asks of this repository's tarball as a clean
 * consumer: one published `.f.js` module and a runtime export it must load;
 * its `types.ts` spelled as a consumer spells it, `types.js`, which resolves
 * to the shipped `types.d.ts`; a declared type, a value of that type, and one
 * that is not — the negative control, which must fail to type-check. The
 * module is one the compiler accepts whole, so the check also covers what
 * the `.f.js` extension promises a consumer: the file ships, loads, and
 * carries its declaration.
 *
 * @type {PackageConsumer}
 */
export const packageConsumer = {
    module: 'fjs/js/prototype/module.f.js',
    value: 'prototypeNames',
    types: 'fjs/js/prototype/types.js',
    type: 'PrototypeName',
    accepted: 'map',
    refused: 'stone',
}

/**
 * What `engines.node` promises: the published CLI compiles a module, and the
 * module it wrote and a library module of the package load. The output is
 * `.mjs`, since `npm init` may declare the consumer's `.js` CommonJS.
 *
 * @type {PackageNodes}
 */
export const packageNodes = {
    versions: consumerNodes,
    commands: [
        `echo 'export default [3, 5].map(x => x * 2);' > doubled.f.js`,
        'npx fjs compile doubled.f.js doubled.mjs',
        `node --input-type=module -e "import 'packed/${packageConsumer.module}'; import doubled from './doubled.mjs'; if (doubled.join() !== '6,10') { throw new Error(doubled) }"`,
    ],
}

/** Repository configuration shared with cache initialization. @type {Setup} */
const setup = {
    nodeExtra: () => [],
    sourceJobs: {
        [selfCompileJobId]: selfCompileJob,
        [irSelfCompileJobId]: irSelfCompileJob,
        [irWasmSelfCompileJobId]: irWasmSelfCompileJob,
        [miriJobId]: miriJob,
    },
    packageConsumer,
    packageNodes,
    smart: true,
}

/** The repository jobs before cache gates are applied. */
export const jobs = ciJobs(setup)

const checks = ciWorkflow(setup)(true)

// Every check waits for lookup. A rejected environment fails lookup, which
// normally runs every check uncached. Protect that fallback as well.
/** @type {GitHubAction} */
export const repositoryWorkflow = {
    ...checks,
    jobs: Object.fromEntries(definedEntries(checks.jobs).map(([id, job]) => [id, {
        ...job,
        environment: id === 'lookup'
            ? "${{ github.event_name == 'pull_request' && 'ci-approval' || 'ci-automatic' }}"
            : "${{ github.event_name == 'pull_request' && needs.lookup.result != 'success' && 'ci-approval' || 'ci-automatic' }}",
    }])),
}

/** Generated independently so main pushes never start the test workflow. */
export const websitePath = /** @type {const} */ (`${_workflowsDirectory}/gen.website.yml`)

/** Website previews on PRs, production deployment on main pushes.
 * @type {GitHubAction}
 */
export const websiteWorkflow = {
    name: 'Website',
    on: { pull_request: {}, push: { branches: ['main'] } },
    concurrency: {
        group: '${{ github.workflow }}-${{ github.ref }}',
        'cancel-in-progress': "${{ github.event_name != 'push' }}",
    },
    permissions: { contents: 'read' },
    jobs: { website: websiteJob },
}

/** Generated apart from the tests, since it reviews rather than checks. */
export const personalNotesPath = /** @type {const} */ (`${_workflowsDirectory}/gen.personal-notes.yml`)

/**
 * The approval of a pull request that changes only its author's personal
 * notes: [`../personal-notes`](../personal-notes/module.f.js) decides, and
 * its GitHub boundary approves, or dismisses the approval it gave once a file
 * outside the notes changes. The checkout is the base branch's, the default
 * on `pull_request_target`, so the code that runs with the token is never the
 * pull request's.
 *
 * @type {Job}
 */
export const personalNotesJob = {
    'runs-on': images.ubuntu.intel,
    'timeout-minutes': jobTimeout,
    permissions: { contents: 'read', 'pull-requests': 'write' },
    steps: [
        uses('actions/checkout', { 'persist-credentials': 'false' }),
        installNode({}),
        {
            run: 'node ./fjs/ci/personal-notes/main.mjs',
            env: { GITHUB_TOKEN: '${{ secrets.GITHUB_TOKEN }}' },
        },
    ],
}

/**
 * Approves pull requests that change only their author's personal notes.
 * It runs on `pull_request_target`, so the workflow is always the base
 * branch's: a pull request cannot change what approves it. It runs again on
 * `edited`, since a new base branch changes the files a pull request carries
 * without a new commit.
 *
 * @type {GitHubAction}
 */
export const personalNotesWorkflow = {
    name: 'Personal notes',
    on: { pull_request_target: { types: ['opened', 'synchronize', 'reopened', 'edited'] } },
    concurrency: {
        group: '${{ github.workflow }}-${{ github.event.pull_request.number }}',
        'cancel-in-progress': true,
    },
    permissions: { contents: 'read' },
    jobs: { approve: personalNotesJob },
}

/**
 * The workflows and environment manifests this repository commits, with its own module as
 * the packed package's consumer. PR approval applies only to test CI.
 * Website uploads live in their own workflow.
 *
 * @type {() => Effect<NodeOp, 0, number>}
 */
export const main = () => step(
    writeCi(repositoryWorkflow),
    () => exitStep(writeWorkflows([
        [websitePath, websiteWorkflow],
        [personalNotesPath, personalNotesWorkflow],
    ])))
