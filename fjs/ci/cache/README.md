# Smart CI

CI records successful jobs and individual checks in the repository's
`build-cache` branch through [Git CAS](../../cas/git/README.md). A job hit
can save a runner. A check hit saves steps inside a job that still needs to run.
Neither restores build outputs.

The repository's own CI enables the cache. The general workflow generator
leaves it disabled, since its input selectors describe this repository.

## Job lookup

On pull requests and merge groups, the read-only `lookup` job runs on Ubuntu
ARM64 with the same locked mise environment as the test jobs. It fetches the
tip of `build-cache` and runs `npm start ci lookup` before GitHub assigns runners
to any of the fourteen test jobs.

The record is the canonical JSON of `{ version: 1, tree, job }`. The tree is
the root tree of `GITHUB_SHA`, resolved with `git rev-parse` on the event's
merge result. The job is its ID in the workflow, such as `windows-arm`. Recreating
a merge commit with the same tree reuses the job. A change to any tracked
file, including a workflow or lockfile, gives every job a new key.

One `git ls-tree` call checks the expected CAS paths for all fourteen jobs. A hit
requires a regular file with the expected Git blob ID at the exact path.
The manager emits one `hit-<job>` flag per job. Only a successful lookup with
an explicit `true` can skip work. Missing outputs, a missing branch or a failed
lookup leave the jobs enabled.

The `pack` job has no record: a cache of successes restores no tarball. It
runs on a `package` miss, and the consumer runs only then and only after
`pack` succeeds. On a `package` hit GitHub skips both. The `node` record
decides `node` alone. A `cov` hit skips the entire coverage run,
including planning and batch synchronization.

## Individual check inputs and keys

`npm start ci init` enumerates file IDs from the checked-out commit with one
native `git ls-tree -r -z --full-tree` call, without reading source blobs or
working-tree files. NUL-delimited records preserve literal paths, and Git's hex
object IDs become the same CBase32 identities used by the cache. This avoids
reopening and decoding pack indexes for every source directory. It builds four
input manifests:

| Group | Inputs |
| --- | --- |
| `fjs` | FunctionalScript, generated files, package/task configuration, CLI and test-runner tooling |
| `js` | Other JavaScript, dependency lockfiles, and `spec/`; includes the `fjs` manifest's key |
| `ts` | TypeScript and its configuration; includes the `js` manifest's key |
| `rust` | Workspace crates, Cargo configuration and locks, and shared build tooling |

The selectors also name files excluded from the cache. Every tracked file must
be selected or explicitly excluded, so adding a new kind of input requires a
decision. Groups may overlap: generated Rust belongs to both `fjs` and `rust`.
Markdown and TODO files under shared CI tooling (`fjs/ci/` and
`.github/workflows/`) are excluded. Documents in the Rust workspace and `spec/`
remain inputs because those checks may read them.

Each check hashes its ordered commands and execution settings, platform facts,
and pinned tool versions into a contract. Its entry contains that contract and
its selected input manifest. Canonical JSON uses `stringifySorted`, SHA-256,
and the existing CBase32 CAS keys. Check names alone never establish a hit.

Compile checks use `fjs`; suites, including `node`'s `npm start t`, use `js`;
TypeScript uses `ts`; Rust checks use `rust`.
On a job miss, `cov` checks its own
[per-target dependency manifests](../../emergent_testing/README.md#testing-and-covering-one-module).
Generated-file drift checks and the WASM demo rebuild have no individual
cache entries. They run whenever their containing jobs run.

Whenever `pack` runs, it runs `npm ci`, checks the TypeScript version so
`prepack` can emit declarations, then packs and uploads the tarball; none of
its steps is gated. The `package` job validates this run's artifact in a
clean temporary directory. Only after all consumer checks pass can it check
out the source for cache reporting and publication.

## Isolated coverage manifests

`npm start cov node` uses the same Git CAS branch through a separate manifest
contract. Each measured target's manifest contains repository-relative paths
and working-tree SHA-256/CBase32 hashes of every immediate authored sibling and
its transitive static dependencies. It also includes coverage settings and the
actual runtime facts, with FunctionalScript's `package.json` version identifying
the tool. Canonical JSON makes the key deterministic. Local edits, proof
inventory changes and runtime changes invalidate the affected success; changing
the FunctionalScript version invalidates every isolated coverage success.
Tool sources are not a shared fingerprint, so edits to the CLI, reporter or
framework at the same version preserve successes unless those files are actual
dependencies of the target. This deliberately permits reuse across same-version
tool behavior changes. The repository root's `package.json` is a required input;
all present ancestor `package.json` files for loaded files inside the repository are
hashed too. New nested package scopes therefore
invalidate the affected manifests. A missing root package file leaves the run
uncached rather than depending on package metadata outside the repository.

Planning uses one runtime probe and one shared dependency graph. Source bytes,
hashes and parsed imports are shared across all targets. Target manifests select
their reachable inputs without rebuilding the graph. Their keys are hashed once,
then checked together against one native Git inventory of `build-cache`;
matching blobs are verified in one
batch against the exact prepared manifest contents. An unsupported directory
leaves independent directories eligible for caching.

Cache-only admission refuses dynamic `import`, `import.meta`, `require`,
`eval`/`Function`, and explicit host-global references. These forms continue
through ordinary coverage without cache reuse; no language semantics change.

A directory's coverage process is skipped only when every measured target has
an exact local success. Before using its plan and after successful coverage, the runner
compares relevant input bytes, sibling inventories, package scopes and resolution
identities against the snapshot, without reparsing or rehashing. Changed inputs
run coverage, including a planned cache hit that became stale, and cannot publish
that snapshot's success. During execution there are no cache lookups, key hashes
or cache writes; the runner remembers stable successes for the recording phase.
Dependency validation includes original import paths and absent nearer package
scopes, so retargeted symlinks and newly added package boundaries invalidate reuse.
After all modules finish, new successful entries are stored in one native Git
`fast-import` commit. An empty batch writes no commit. Failed coverage contributes
no manifest, while other modules' successes are retained. Incomplete dependency
analysis, unsupported preload settings and cache failures are reported and run
uncached. [Measurement records](../../emergent_testing/cov/measurements.md)
distinguish full planning, reporter startup and earlier preparation-only timings.

With `npm start -- cov node --sync`, the command fetches the remote baseline
at startup and publishes once after module processing and batch recording.
Modules and cache hits do not synchronize individually. The final publication
also retries pending local successes. Concurrent additions are fetched and
replayed on top of the latest remote parent using normal push retries. The
local branch is then refreshed for subsequent runs. Without the flag, only the
local branch is read or updated. The source checkout is untouched.

Native children inherit stdout and stderr for live reporter output, retaining
the existing quiet Node reporter's filtering. Its small admission-check module
does not import the cache or dependency planner. After a child finishes, each
target prints its repository-relative filename followed by `...Ok` or
`...Failed`. Failures also identify the command and directory. Cache hits launch
no child and print only `...Cached` for each target.

On a job miss, `cov` supplies the bot's author/committer identity and enables
`--sync` only for same-repository runs outside Dependabot. Forks, Dependabot
and generic generated workflows use local caching without publication.
The job reports its own success separately after coverage passes. If coverage
fails, a retry can still reuse the successful modules from the batch.

## Job lifecycle

Each job using the individual check cache sets up mise and fetches the tip of `build-cache`
into the local cache branch and `refs/remotes/origin/build-cache`. The remote
ref preserves the initial publication baseline.
Initialization uses `GITHUB_JOB` to select the checks and platform directly
from the same repository configuration used by the CI generator. It takes no
arguments and needs no custom environment variables or generated settings files.
Initialization pins the local branch tip once with `git for-each-ref`. For
each check, `git ls-tree` looks up the expected CAS path at that commit.
Only a regular blob at that path is read with `git cat-file`. Git handles
pack indexes and delta chains. Initialization hashes the UTF-8 manifest in
chunks so it can exceed the 128 KiB limit of one vector. A missing branch,
missing file, or key mismatch counts as a miss. If Git fails or its output
exceeds the 16 MiB blob capture limit, initialization fails before publishing
any hit flags and the workflow runs the checks.

Initialization writes one hit flag per check to `$GITHUB_OUTPUT` and saves the
original check manifests under `$RUNNER_TEMP`.
A shared install runs when any dependent cached check misses. Package
production and consumer validation use the artifact handoff described above
rather than a shared successful-check gate.

`npm start ci report <check>` stores a check's manifest after it succeeds.
For example, `node` records its `npm start t` result as `suite`. The command
participates in the key, so an earlier combined-coverage success cannot skip it.
The reporter looks up only the entry's own path and adds a missing one through
one native `git fast-import` commit, with the same writer as isolated coverage.
Its cost does not grow with the number of entries. An entry that is already
there needs no commit, and one whose content does not match its key is
written again.

At the end of each eligible job, `npm start ci report job` resolves the root
tree of `GITHUB_SHA` and records it with `GITHUB_JOB` after all required steps
pass. This works even when all individual checks hit on a new tree.
`package` and `cov` report directly without running `ci init`.
The final `npm start ci publish` step pushes the job record together with any
new check records. A failed job can still publish earlier successful checks.
Each job publishes independently,
so another job's failure leaves its success available for a retry. Fork and
Dependabot pull requests do not publish.

The workflow supplies the bot's name and email through `GIT_AUTHOR_NAME`
and `GIT_AUTHOR_EMAIL`, and the reporter refuses to write without them. It
does not resolve identity through Git config, whose credential includes
belong to checkout.
The workflow also supplies `GIT_COMMITTER_NAME` and `GIT_COMMITTER_EMAIL` to
the publisher for cache publication commits.

Publication compares the committed trees of the local cache branch and that
initial remote ref. An unchanged tree needs no push, regardless
of differences in commit metadata. A missing local branch means there
is no cache information to publish; a missing baseline permits the first
publication. These decisions use Git refs and trees, without marker files.

When there is new information, publication squashes the job's additions into
one commit whose sole parent is the initial remote tip, or a root commit for
the first publication. It makes at most ten normal push attempts, without force
pushing. After a failed push, it fetches the current `build-cache` tip and
merges its tree with the local cache branch by `git merge-tree`. If the
combined tree matches the latest remote tree, it stops without committing or
pushing. Otherwise it creates a replacement commit with the latest remote tip
as its sole parent and retries. Published history stays intact and linear;
shallow baselines and independently created cache roots are supported.

Git plumbing captures output through an argument-vector subprocess, without a
shell, so Windows and POSIX jobs pass paths and arguments literally.

Fetches and pushes run from the source checkout so Git uses the credentials configured there by
`actions/checkout`. No step checks out the cache branch: publication builds
trees and commits in the object database alone, never writes every entry to
disk, and leaves the source checkout untouched. `git merge-tree --write-tree`
needs Git 2.38 or newer. Concurrent reports accumulate without rerunning the
checks that produced them.

Cache fetch, initialization, reporting, and publication are best effort.
If initialization fails, all checks run and skip their individual reports.
The job can still record and publish its success using the root tree and
job ID alone. A report failure does not block later checks. The checks themselves
still fail the job on error. Publication stops if fetching or merging fails, or
after ten unsuccessful push attempts. Unpublished entries only cost another run.

The whole-check cache supports only committed CI snapshots; isolated coverage
manifests additionally support local working-tree bytes. The checkout uses LF
line endings. Symlinks, submodules, or unrepresented inputs cannot certify a
check. The root tree includes executable mode bits. Individual checks still
use blob IDs without mode bits. The
platform key is as coarse as the runner label and tool pins: runner patch
levels and the image's unpinned SDKs are deliberately outside it. Entries are
trusted claims by whoever can push to `build-cache`.

## Cleanup and extensions

To invalidate entries, check out `build-cache` in a separate worktree, delete
the relevant `.cas/` paths, commit, and push. When invalidating a check,
also remove the job records that would skip it. To rerun a job with its
individual checks still cached, remove only that tree's record for the job.
Removing every `.cas/` entry forces all jobs and checks to run again.
Git's storage reclamation is separate.

To add a finer check, declare all of its inputs and its ordered steps, including
the setup those steps depend on. Give it its own contract and report only
after the whole check succeeds. Overlapping input sets are supported; build
outputs consumed by an uncached step must still be produced in that run.

[Follow-up work](../todo/smart-ci-follow-ups.md) covers local execution,
generator input selection, and improvements justified by measurements.
