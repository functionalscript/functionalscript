# Agent Instructions

This repository is a monorepo with two code bases:

| Directory    | Language                                | Notes                                       |
| ------------ | --------------------------------------- | ------------------------------------------- |
| `fjs/`       | FunctionalScript (`.f.js`) / TypeScript (`types.ts`) | The language, its standard modules, and the `fjs` CLI |
| `nanvm/lib/` | Rust                                    | NaNVM, the native FunctionalScript VM       |

Issues live in `todo/` directories, **not** on GitHub. Check them for existing
work before starting, and check that no open pull request, draft or not, already
works on the same `todo/`. Claim a task by opening a draft pull request for it
at once ([SESSION.md](./doc/SESSION.md#claim-the-task)).

Use mise through `./dev.sh` for development; see §2.

**Check what the change touches, not the whole tree.** CI runs every suite on
every platform ([§7](#7-continuous-integration)) and gates the merge; a session
runs the checks its diff calls for and skips the rest. A scoped run takes
seconds where the full suite takes minutes, and the full run is CI's job.
Which checks a diff calls for is a judgement, made before every commit and
push; these are its usual answers:

- **Markdown only** — docs, `todo/`, the changelog: nothing.
- **FunctionalScript, JavaScript or TypeScript**: `tsc`, then the tests under
  the changed directory — `cd` into it and run `npm start test` — and, for a
  new or changed module, its proof coverage scoped the same way
  ([CONTRIBUTING.md](./CONTRIBUTING.md#running-tests-under-a-subtree)). An
  authored `.f.js` or the compiler adds `npm start compile`, from the
  repository root.
- **Rust**: `cargo test`, `cargo clippy -- -D warnings` and
  `cargo fmt -- --check`, with `cargo test -p <crate>` where one crate is
  enough.
- **A generator's source or input**: `npm run gen` first, then whatever its
  output calls for. CI fails on a stale `gen.*` file.

Whoever writes a change knows what it touches, and that is the judgement asked
for: what reads the file, not what its extension is — a `Cargo.toml` is Rust,
and so is a README a module pulls in with `include_str!`; a
`package-lock.json` is what `npm ci` checks. A wrong guess costs one red CI
run, which is what CI is there to catch.

The scope is the changed directory, not its importers: a change to a module
half the tree imports is tested by CI's full run, which is what that run is
for and why every pull request waits for it. Do not wait idly for CI, but
maintain open pull requests before starting new work. Pending CI is not
permission to extend a stack; follow the maintenance gate in
[SESSION.md](./doc/SESSION.md#maintain-open-pull-requests-first).
A full local run — `node --test`, `npm start cov node` — is a choice, never a
requirement: take it when an answer CI would give later is worth having now.
Each check must complete with exit code 0
and an observed final summary; a partial or interrupted run is not a result. If
a check's tool is unavailable, you are outside the shell: enter it, or report
the PR as unready; do not treat an unavailable required check as passing. `tsc`
in particular is not a dependency of this package, and `npx tsc` does not run
the repository's compiler: with nothing to resolve in `node_modules` it fetches
whatever the registry calls latest.

Three principles outrank everything else. **Always prefer simplicity and quality
over optimization** — never optimize prematurely, and never at the cost of
simplicity; but never write quadratic code either, not even the first time:
the right complexity class is chosen when the code is written, not after a
measurement exposes it ([DESIGN.md §1](./doc/DESIGN.md#1-simplicity-first)).
**Maximize signal-to-noise** — make the high-level structure obvious; put
details and edge cases at the leaves, not in the main flow. **The API is the
most important part of quality** — if a new version can have a better, simpler
API, change it; breaking changes are the right call whenever they improve the
API. The full set, which governs both code bases, is [DESIGN.md](./doc/DESIGN.md).

Before proposing changes to FunctionalScript syntax or semantics, read
[DESIGN.md §12](./doc/DESIGN.md#12-preserve-harmless-javascript-conventions).
Preserve harmless JavaScript conventions and justify restrictions. A new
language feature must start with a `todo/` proposal explaining its benefits and
drawbacks, and receive formal, explicit approval from the language designer
before implementation.

This file is a map: each section below holds the facts you must not violate and
links to the document that holds the rest. Read a linked document when the task
actually touches its subject.

## Contents

1. [Workflow](#1-workflow)
2. [Environment and running tests](#2-environment-and-running-tests)
3. [FunctionalScript and TypeScript (`fjs/`)](#3-functionalscript-and-typescript-fjs)
4. [Rust (`nanvm/lib/`)](#4-rust-nanvmlib)
5. [Pull requests and releases](#5-pull-requests-and-releases)
6. [External tools](#6-external-tools)
7. [Continuous integration](#7-continuous-integration)

---

## 1. Workflow

**Open pull requests come first.** At session start or resume, before starting
another step or opening a PR, after each push or long-running check, and before
handing back to the owner, inspect review feedback, CI and merge readiness for
all open PRs assigned to your session, including drafts and lower stack members.
Act on available findings before new feature work. Do not rely on the owner to
bring failures or comments to you. Follow the
[maintenance gate](./doc/SESSION.md#maintain-open-pull-requests-first).

These habits come before the procedure:

- **Be proactive.** If you see something that would improve or simplify the
  task — a better API, a step that makes another unnecessary, a design the
  request did not ask for but would be better served by — propose it and ask,
  rather than silently doing what was asked or silently doing something else.
- **Reuse code; export what you need.** Do not hesitate to make something in
  another module public when the task needs it: export it and import it,
  rather than copying it or working around it. A copy is a second
  implementation that will drift; an export is one. The same goes for a value
  held inline that a consumer needs a handle on — a rule a grammar writes
  inside another, say — export it under a name.
- **Use the actual input contract.** FJS immutability guarantees acyclic
  constructed container graphs. Do not add cycle checks or host-mutation
  fixtures for FJS APIs. Compiler and VM output preserves its invariants by
  construction; validate separately supplied EDAG data once where it enters.
  Outbound conversion to `unknown` does not create a reverse-admission
  requirement. A speculative host contract written into a TODO does not
  authorize new validation machinery or tests; an actual requested host
  boundary needs its own scoped contract.

File an issue in `todo/`, next to the code it describes, when the work is worth
tracking — a problem statement is enough. Except for
[new language features](./doc/DESIGN.md#12-preserve-harmless-javascript-conventions),
a design is not a gate: it grows one pull request at a time — an
underspecified `todo/`, then details and ideas, then an implementation — and
none of them waits on the document being complete. What every step owes is
direction and consistency: a `todo/` that contradicts the code or another
`todo/` is corrected, not built on, and deviating from a design is fine where
deviating silently is not
([DESIGN.md §3](./doc/DESIGN.md#3-design-before-implementation)). Write the
code plus its proof, run `npm run gen` where a generator or its input changed,
run the checks above, and delete the `todo/` issue file the PR fixes, if there
is one.

A file or directory whose name starts with `gen.` is generated, and so is
everything inside a `gen.*` directory: change its generator, never the output,
and never give a handwritten file that name. Every committed generated file
follows it; `.gitattributes` marks the names
([CONTRIBUTING.md](./CONTRIBUTING.md#naming-generated-files)).

Format, priorities, where each issue file belongs, and how GitHub-reported bugs
become `todo/` files: [todo/README.md](./todo/README.md). How one session takes
one task from its `todo/` to the last pull request merged — a stack of small
pull requests, and a question at every step: [SESSION.md](./doc/SESSION.md).

### NUL spelling in JavaScript and FunctionalScript

Never use the `\0` escape in source code, including proofs, demos, helpers
and host adapters. Its interpretation depends on the following character.
Use `\u0000` consistently, or `\x00` where the string grammar admits it
(single-quoted FunctionalScript strings). Double-quoted strings and templates
use `\u0000`. The shorthand stays outside FJS's accepted escape subset;
the compiler tokenizer and dependency scan reject it.

Literal backslash-zero text, such as `\\0` in a rejection-test input or a
diagnostic, is different: preserve that text rather than changing its meaning.

### Numeric notation

Prefer hexadecimal literals where the value represents bytes, Unicode code
points or code units, bit masks, binary-format tags, byte weights, or integer
limits defined by a bit width. Apply this to authored source and proof inputs
and expectations alike: `0xff`, `0xd800`, `0x80`, `0x1_0000`, and
`0x7fff_ffffn` make that structure visible. Preserve the value; add `0x` to the
hexadecimal digits of the value, not to its decimal spelling.

Use `_` separators in long numeric literals, grouping from the right: three
digits for decimal (`1_000_000`) and four hexadecimal digits for hex
(`0x1_0000_0000`). Keep short literals ungrouped, and preserve required text
formats in strings, serialized data, and source fixtures parsed as documents
whose number grammar does not accept separators (such as DataJS vectors).

Keep decimal for counts, indices, bit widths and shift amounts, durations,
protocol status/error numbers, and decimal arithmetic or conversion examples.
A power of two alone is not a reason to use hex: a buffer length may read better
as a count. Keep serialized decimal text (such as JSON numbers) in its required
format. Rust floating-point literals cannot use hexadecimal integer syntax;
use a named integer limit or an explicit integer-to-float cast only when that
clarifies the code. Prefer existing named constants or encoder calls when they
explain the value better than either literal spelling.

## 2. Environment and running tests

Use mise for development and CI. See [setup](./doc/mise-trial/README.md)
for platform prerequisites, supported versions and optional runtimes.

```sh
mise trust
mise install --locked
./dev.sh node --version
./dev.sh npm ci
./dev.sh npm test
```

The startup Node version must match `fjs/ci/config/module.f.js` exactly.
`./dev.sh <command>` runs one command in the selected environment; no arguments
opens an interactive shell. Windows users can run `.\dev.ps1 <command>` from
PowerShell; no arguments opens an interactive PowerShell. Native compilers,
platform SDKs and 32-bit libc remain host prerequisites. Linux x64 needs `gcc-multilib libc6-dev-i386` for i686 checks.

Run checks scoped to the changed directory as described above and in
[CONTRIBUTING.md](./CONTRIBUTING.md). Use the environment's `tsc`; it is not an
npm dependency of this repository. Verify startup in a user-trusted checkout;
keep untrusted review code sandboxed.

## 3. FunctionalScript and TypeScript (`fjs/`)

Business logic under `fjs/` belongs in FunctionalScript: write it in `.f.js`.
Use plain `.mjs` only where code must perform effects or depend on host
JavaScript behavior; effect implementations, platform adapters, runners and
test harnesses are examples, not a closed list of exceptions. Keep such `.mjs`
files thin: isolate the impure or host-specific boundary there and move
business logic into FunctionalScript. Existing `.mjs` files that violate this
rule are migration debt, not precedent: find or file a co-located `todo/` to
extract the business logic as soon as possible.

**`.f.mjs` is banned.** Authored FunctionalScript is `.f.js`: a module, a
proof or a demo that the compiler of the same revision accepts whole. No
`.f.mjs` file exists in the repository and none may be added, as a new file
or by renaming one back. `npm start compile` from the repository root holds
every `.f.js` to that. Where the compiler refuses what you wrote, rewrite it
until it is accepted ([CONVERTING.md](./doc/CONVERTING.md)); where the
language lacks what the task needs, that is a `todo/` proposal for the
language ([DESIGN.md §12](./doc/DESIGN.md#12-preserve-harmless-javascript-conventions)),
never a file under another name.

**A host proof is for an effect, and for nothing else.** A `proof.mjs` proves
code that performs effects: its sibling `module.mjs`, or an effect program
observed through real files, sockets or a DOM. It is not where a case goes
because the compiler refused it in `proof.f.js`. A host built-in used as the
reference, a method read as a value, a counter a closure mutates, a value no
FunctionalScript expression builds: none of these is an effect, and a case
that needs one is rewritten in FunctionalScript or removed
([fjs/AGENTS.md §1.6](./fjs/AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
Existing `proof.mjs` files that prove no effect are migration debt, not
precedent ([host proofs for effects only](./todo/host-proofs-for-effects-only.md)).

Every new `.f.js` module ships a co-located `proof.f.js`, with
**100% proof coverage** — every export called, every line executed, every branch
taken.
Values are immutable (no in-place mutation, no `.push`/`Map#set`/index
assignment), there is no `try`/`catch` and no regular expressions, and types are
written in JSDoc with a sibling `types.ts` for a type-level API. No authored
`.mjs` anywhere in the repository — `fjs/` or not — may contain a **file-scope**
JSDoc `@typedef`; function-local typedefs are allowed. Named types live in
`types.ts` (the public declaration closure) or an optional `private.ts`.

Testing, documentation, and the full coding style: [fjs/AGENTS.md](./fjs/AGENTS.md).
Compiler representations and pass ownership:
[compiler architecture](./fjs/compiler/architecture.md).

## 4. Rust (`nanvm/lib/`)

`cargo test`, `cargo clippy`, and `cargo fmt -- --check` all have to pass. Avoid
`macro_rules!` — declarative macros hide types from tooling and contradict this
repository's preference for explicit, locally-readable code.

Generated Rust and handwritten callers use NaNVM’s concrete value types.
Use `nanvm_lib::vm::Any` for a value and `Result<Any, Any>` for an operation
that can throw. The [VM API](./nanvm/lib/src/vm/README.md) describes value
identity and the operations that borrow their operands.

Commands and Rust coding style: [nanvm/lib/AGENTS.md](./nanvm/lib/AGENTS.md).

## 5. Pull requests and releases

An LLM agent creating or updating a PR, including drafts, links to its working
session in the description's trailer block and preserves existing session
links on updates. Developers working without an LLM agent need no link. See
[CONTRIBUTING.md](./CONTRIBUTING.md#commit-messages) for the required format.

A PR implements only one feature or improvement, with minimal code changes, and
every check above passing. Its title and description become the merge commit
on `main`, so write them as one: a `<topic>: <short description>` title and a
description. **A PR adds no changelog file** — the changelog is written once per
release, from the PRs that shipped in it. A release is two PRs: one bumps the
version, and once that version has published, a notes PR writes its file
([release procedure](./changelog/RELEASE.md)).
Before 1.0, `Changelog:` sections and
`**BREAKING CHANGES:**` notices are optional; regular releases are `0.X.0`,
regardless of whether their changes break the API. Urgent fixes start at
`0.X.1`, based on the `gitHead` of the corresponding `0.X.0` release; further fixes
increment the patch from the previous fix release. A PR that changes no
observable behavior omits the section. Breaking changes are welcome when they
improve the API — explain them and update every importer in the same PR.
The release policy after 1.0 remains undecided
([post-1.0 release policy](./todo/post-1.0-release-policy.md)).

**Merge the knowledge.** A small step merged with what was learned written down
beats two hundred iterations of a PR that never lands. Answer a review, don't
absorb it — and never only in the thread, which is the one place the answer
will not survive. A crash may be deferred behind a `todo/` naming the input
that breaks it; a **regression** may not, and neither may **silence** — an
unsupported input is refused, never answered with a plausible wrong value
([DESIGN.md §10](./doc/DESIGN.md#10-refuse-what-you-cannot-handle)).

Which comments to fix, which to push back on, and what a push-back leaves
behind: [REVIEW.md](./doc/REVIEW.md). What to raise when reviewing, what to ask
for, and when to approve: [REVIEWING.md](./doc/REVIEWING.md).
Commit-message format and the PR checklist:
[CONTRIBUTING.md](./CONTRIBUTING.md#opening-a-pull-request).
Changelog entry rules, breaking changes, and versioning:
[changelog/README.md](./changelog/README.md).
How a release is published and its notes written: [changelog/RELEASE.md](./changelog/RELEASE.md).

## 6. External tools

**Do not call an external tool from our code — a CI step, a script, a
generator — without approval first.** `grep`, `sed`, `awk` and their kin
included.

Text matching is not analysis. A pattern over source text cannot tell a JSDoc
tag from the same characters inside a string or a comment, so a check built on
one returns confident answers it has no basis for. A `grep` guard for `@module`
placement flagged the very file whose assertions named the guard, and its
companion could not have seen a missing tag in any file that mentioned the tag
anywhere — a check that cannot fail is indistinguishable from one that passes.
Where a rule needs real analysis, the answer is an established tool that parses
what it checks — ESLint for JavaScript, Clippy for Rust — proposed and approved
before it is added, never a pattern that approximates one.

**Leaving the check undone is the better trade against that complexity.** A
rule no available tool can express stays written down and unenforced. That is
honest, and cheaper than machinery whose failures are silent.

Keep simple tasks simple; a script earns its place only where the task genuinely
is not. Instances predating this rule are not precedent for new ones.

## 7. Continuous integration

The generator in `fjs/ci` owns the committed workflows; run `./dev.sh npm run gen`
after changing its sources or inputs. Fifteen of the sixteen test jobs use mise, across
Linux, macOS and Windows on x64 and ARM64. Each native or runtime check remains a
separate workflow step. The additional `cov` job caches isolated Node coverage
by dependency manifest and synchronizes successful manifests in one batch at
the end of a run when permitted; `node` runs the full source test suite with
its own successful-check cache. The Ubuntu ARM64 lookup job checks all sixteen
test jobs by root tree and job ID. The uncached `pack` job builds and uploads
a fresh tarball when `package` misses, and is no test job itself.
The `self-compile` job compiles the compiler with itself and compares the two
writes; it is a job of its own, with a longer limit than the others, and one
cached check. The `ir-self-compile` job does the same through the IR: Node and the
native program made of the C that Node wrote write the same C, and
`ir-wasm-self-compile` does it through WebAssembly: the module that Node wrote,
run in the JavaScript host, writes itself. Neither is a required check.
The `miri` job runs the tests of `nanvm-lib` under Miri, on a pinned nightly
toolchain that no other check uses.
The separate `package` job downloads that artifact and tests it in a clean
temporary directory, using `setup-node` and npm-installed TypeScript without a
checkout or mise. Only after validation passes can the job check out the
repository to publish its own success.

`fjs ci` requires the caller's committed mise manifest and lock. It writes only
the CI and publishing workflows. See [the generator](./fjs/ci/README.md).
