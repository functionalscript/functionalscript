# Continuous integration workflow generator

`fjs ci` writes `.github/workflows/gen.ci.yml` and
`.github/workflows/gen.npm-publish.yml`. Jobs use the checkout's committed
mise manifest and lock for source checks; callers must provide those files. The
package consumer uses direct Node and TypeScript installation. This replaces the
previous generated environment API. `Setup.environment` is removed because
this branch has one environment manager.

The sixteen test jobs cover Linux, macOS and Windows on x64 and ARM64, canonical
Node, Deno, Bun and SpiderMonkey checks, the compiler compiled with itself, the
IR's compiler compiled with itself through C and through WebAssembly, NaNVM's
tests run by Miri,
dedicated Node coverage and the npm package consumer. Native Rust debug/release
tests and Clippy, i686 Linux/Windows checks, Linux ARM formatting and four WASM
targets, SpiderMonkey compilation/tests, TypeScript, compilation, coverage and
packed-package checks remain separate steps. Host compiler/SDK prerequisites
still apply.

The `pack` job builds the tarball with `npm pack` and uploads the
`package-tarball` artifact. It is a producer, not a test job, and has no cache
record. Its `npm ci` and compiler version
check are there because `npm pack` invokes the declaration-producing `prepack`
hook. The `package` job waits for `pack` to succeed, downloads that
artifact into `runner.temp/consumer`, installs pinned Node with `setup-node`
and pinned TypeScript through npm, then runs the declaration, runtime-import
and negative type checks. It then installs the tarball with `--engine-strict`
and runs its CLI on each Node of `consumerNodes`: the oldest one
`package.json`'s `engines.node` admits, and Node 24. Consumer validation has no checkout or mise setup.
Only after it passes can the job check out the repository to publish its own
success. A `package` hit skips both `pack` and the consumer; a miss runs both,
whatever `node` does. The two no longer wait for the source checks.

The three ARM platform jobs run the host proofs in four processes at once
(`node --test --test-concurrency=4 ./fjs/emergent_testing/js-only-parts/*.mjs`).
The four entries split one list of proofs, so each proof runs once. The Deno and Bun jobs run
`fjs-only.mjs` through their native runners without coverage. Bun allows 30 seconds per
test because parser stress proofs can exceed its default five seconds. `node`
runs the full authored FJS suite via `npm start t`, using the built-in reporter
without coverage and the successful-check cache's `suite` entry. The dedicated
`cov` job runs `npm start cov node`, checking each module directory's own proofs
in a fresh Node coverage process with 100% line, branch
and function thresholds. The command reuses exact successful dependency
manifests from the local `build-cache` branch. Same-repository runs outside
Dependabot pass `--sync`, saving successful manifests and publishing one batch
after all modules finish; forks and Dependabot keep local batch recording only.
The full test suite retains proofs outside measured module directories.
Each measured file in the isolated run prints `...Ok`, `...Cached`,
or `...Failed`; native output streams live through the quiet reporter. SpiderMonkey
compilation and FJS tests run in the dedicated `spidermonkey` job on ARM Linux.
The canonical Node job runs `npm start deps` after type checking and before
compilation and the full test suite. It checks generic AST formation for every
authored `.f.js` and `.f.mjs` file, including proofs, demos and helpers. While generic AST
coverage is incomplete, this step temporarily uses `continue-on-error: true`: it
reports parsing failures without failing the job. It runs whenever `node`
runs, even when all individual checks hit. Restore failure gating once all
authored files parse
([dependency graph follow-up](../todo/module-dependency-graph-command.md)).
Intel platform jobs retain native Rust checks but do not run fjs tests.
Host-JS proofs run without suite-wide coverage across all three ARM platforms; Deno
and Bun host-JS runs remain part of the later six-job allocation.

Suite cache keys retain the conservative `js` input rung. The selected command
and `package.json` participate in the key, so old coverage results cannot certify
the `npm start t` run. Narrowing the inputs requires a separate dependency audit.
On a `cov` miss, the coverage command checks its own
[per-target dependency manifests](../emergent_testing/README.md#testing-and-covering-one-module).
Unsupported dependency analysis remains uncached.

## Starting CI on a pull request

In this repository, open the **CI** run and choose **Review deployments**.
Select `ci-approval` and approve it to start `lookup`. Every other job
depends on that lookup. A new push cancels the previous run and needs
fresh approval. If the lookup job fails, the uncached jobs request approval
again. Merge queue runs use `ci-automatic` throughout.

Before enabling this workflow, configure `ci-approval` under **Settings →
Environments** with at least one required reviewer. GitHub creates missing
environments without protection, which would let PR jobs start automatically.
Leave `ci-automatic` unrestricted and keep both environments free of secrets.
CI approval is separate from the required pull request review. These settings
apply only to this repository's CI workflow.

## Files

- `config/module.f.js`: exact accepted tool versions and runner/action pins.
- `environment/module.f.js`: manager-independent command assembly.
- `mise/module.f.js`: locked setup and command execution, including supplements.
- `rust`, `node`, `bun`, `deno`, `spidermonkey`: check builders.
- `package`: isolated declaration and runtime consumer steps.
- `smart`: successful-check caching; `cache`: input classification and keys.
- `self`: this repository's consumer and additional jobs; `self_compile`,
  `ir_self_compile` and `ir_wasm_self_compile`: those jobs; `miri`: the Miri job.

On pull requests and merge-group entries, a read-only `lookup` job on
Ubuntu ARM64 checks [the cache](./cache/README.md) for all sixteen test
jobs. GitHub can skip jobs that passed on the same root tree before
assigning runners. Each job publishes its own success at the end of its run
when permitted. A failed lookup leaves all jobs enabled.

The built-in `fjs ci` writes twelve: the other four, `self-compile`,
`ir-self-compile`, `ir-wasm-self-compile` and `miri`, are this repository's own
(`Setup.sourceJobs`). Both generators also write `pack`, which the lookup does
not cover.

In `self-compile` the stable CLI compiles its own entry point,
then the Node host runs that generated program to compile the same source again.
The cached check compares the two outputs byte for byte. It is a
job of its own because the two writes take longer than every other check of
`node` together; its limit is `selfCompileTimeout`. `ubuntu-arm`, the platform
job that also runs the WebAssembly checks, has `wasmPlatformTimeout`; every
other job has `jobTimeout`.

In `ir-self-compile` the compiler of [`fjs/ir/build`](../ir/build/module.f.js),
run on Node, writes itself as C, the runner's C compiler builds that, and the
native program writes the C of the same sources again. The cached check
compares the two directories byte for byte. The program is built without
link-time optimization or a profile, which take longer than they save in one
run. `make` and the C compiler are host prerequisites, as they are for the Rust
checks, so mise installs nothing for this job beyond the common tools. The job
is for work on the IR and is not meant to be a required check.

In `ir-wasm-self-compile` the same compiler, run on Node, writes itself as a
WebAssembly module, and that module, run by
[`fjs/ir/host/js/run.mjs`](../ir/host/js/run.mjs), writes the module of the
same sources again. The cached check compares the two byte for byte. It is what
finds a JavaScript host that cannot carry a program of this size, which the C
job never runs. It is not meant to be a required check either.

In `miri` the tests of `nanvm-lib`, the crate that holds NaNVM's handwritten
`unsafe`, run under [Miri](https://github.com/rust-lang/miri), which reports
the undefined behaviour and the leaks a native run passes over. Miri ships
with nightly Rust alone, so the job installs the nightly `config` pins as
`miri`, with `rustup`, beside the stable toolchain mise installed; no other
check uses it, and it is in neither the mise manifest nor its lock. The run is
one cached check of the `rust` rung. It sets
`MIRIFLAGS=-Zmiri-no-extra-rounding-error`, and the tests too large for an
interpreter are ignored under it; both, and the crates Miri does not run yet,
are [Miri coverage](../../nanvm/lib/todo/miri-coverage.md). To move the pin,
choose a date whose nightly has the `miri` component and run the check with
it ([NaNVM's commands](../../nanvm/lib/AGENTS.md#1-commands)).

On a job miss, source jobs still reuse individual checks. The coverage batch
can include successful modules from a failed run. Only a passing run records
the `cov` job as successful.
There are no website jobs, push triggers, or deployment gates in `gen.ci.yml`.

Add `cov`, `package`, `pack` and `self-compile` to GitHub's required status
checks when they are ready to gate merging. `pack` has to be required with
`package`: a failed `pack` skips the consumer, and GitHub reads a skipped
required check as passed.
The workflow does not update the repository's branch rules.

The separate generated `gen.website.yml` workflow contains the `website` job.
It runs on pull requests, including drafts and forks, and pushes to `main`.
It builds the WASM demos, styled Rust documentation and website using the mise
lock. Same-repository PRs upload previews and update a bot comment with the
actual URL; forks build without uploading. Main pushes deploy production.
Other branch pushes do not create previews. The website is not a required
merge-queue check, so its workflow does not run on merge-group events.

Website concurrency cancels superseded PR runs and serializes main uploads
without cancelling an active deployment. Build steps receive no upload secrets;
the Cloudflare token and automatic Actions token are confined to the upload
steps that need them. Both Rustdoc and website generation receive the same
commit and branch metadata. No additional settings or third-party actions are
required; see [deployment](../website/README.md#github-actions-deployment).

The generated `gen.personal-notes.yml` workflow approves a pull request that
changes only its author's personal notes, the files under
`doc/<author's login>/`, when the author has write access
([`personal-notes`](./personal-notes/module.f.js)). It runs on
`pull_request_target`, also when a pull request is edited, since a new base
branch changes its files. The workflow and the code it runs are the base
branch's, so a pull request cannot change what approves it, and the pull
request itself is read through the API, never checked out. Once a file outside
the notes changes, it dismisses the approval it gave. It needs two repository
settings: "Allow GitHub Actions to create and approve pull requests", and an
Actions policy that lets `pull_request_target` run, since GitHub's default
policy for public repositories can block that event. Without the second, the
workflow never starts and every pull request waits for a person.

## Usage

Run `./dev.sh npm run gen` after changing a generator or input. Commit generated
workflows with their source changes. Regeneration only needs Node; tool lock
refreshes are separate. The cleaner deletes every `gen.*` output before writing
it again, so retired generated assets become deletions.

`ci(setup)` accepts `nodeExtra(os, architecture)`, optional `packageConsumer`,
`packageNodes`, `smart`, and `mergeQueueOnly`. Injected shell scripts pass unchanged through
`FJS_CI_RUN` to `bash -e -c` inside the selected environment. The packed consumer
runs in its own job, under `runner.temp`, with its own `setup-node`.

Job and check caching (`smart: true`) is supported only for FunctionalScript's
own repository. `fjs ci init` selects `GITHUB_JOB` from the configuration in
`fjs/ci/self`; it does not receive the caller's `Setup`. Other projects should
leave `smart` unset so their checks run normally. An unknown job ID makes cache
initialization fail, and the generated workflow falls back to running the checks.

`ciWorkflow(setup)(rust)` builds the test workflow and `writeCi(workflow)`
writes CI and npm publishing files. The repository-owned `self` module also
writes the independent website workflow. The generic `fjs ci` command keeps
its pull-request and merge-group triggers. Both generic and repository
workflows include the `cov` job. Generic workflows use local coverage caching.
This repository also enables end-of-run batch synchronization on permitted CI runs.

Optional `extraJobs` adds fully assembled project jobs after the platform setup
and check-cache transformations. Callers provide their environment setup and
use distinct job IDs; the built-in generator adds none. This keeps this
repository's website build out of other projects' workflows.

Publishing retains its separate `setup-node` workflow and npm provenance.
See [platform setup](../../doc/mise-trial/README.md) and
[CI details](../../doc/mise-trial/CI.md).
