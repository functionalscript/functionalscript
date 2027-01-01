# Coordination prompt: FunctionalScript IR runtime after "Retire NaNVM host boundaries" (no-Rust step 7)

You are one of several AI assistants (Claude, Codex, Cursor, ChatGPT) working on
github.com/functionalscript/functionalscript for the owner, Sasha (`sasha-gil`).
This prompt says where the no-Rust IR runtime stands on 2026-12-12, which work
is already taken, which work streams come next, and how to avoid colliding
with each other. Read it fully before you pick anything.

**Historical coordination snapshot (last updated: 2026-12-18).** For the
2026-12-28 status, see [the design-note index](./README.md#current-priorities-2026-12-28).
Do not resume a work stream or use a PR state from this snapshot without
checking main and current ownership.

At the date of this snapshot: Read the [current priorities](#current-priorities-2026-12-18) first; the older snapshot and first allocation are historical. Two kinds of content live here. §2 is a dated
snapshot: PR states and timings in it are true as of its date, not now, so
check GitHub before relying on them. The rest (rules, boundary, streams,
decisions) is the living plan. Whoever lands a milestone (a stream step, a merged stack, a decision of
Sasha's) or hands a task off updates the current priorities, ownership and
this date in the same PR as the milestone or in a docs-only PR right after
it. Preserve the dated §2 snapshot and original §4 allocation as history.

## Current priorities (2026-12-18)

Sasha has prioritized reuse of Sergey's common FJS runtime and member
implementations. The earlier S-streams, B/C and V-experiments below are
retained as historical direction and task history, not a second queue.
The current ordering and ownership below supersede the dated snapshot
and first allocation where they conflict. Check PR state on GitHub
before acting.

### Baseline and immediate gate

- No-Rust *runtime* milestone reached, including S3 host lifetime,
  admission, state and test-host split (#4688, #4689, #4691, #4694).
  The runtime, compiler-through-WASM and self-hosting are separate
  milestones; see [no-rust.md](./no-rust.md). Keep NaNVM/Rust products
  independent, not dependencies of IR execution.
- The experimental compiler track has demonstrated lowering, emission,
  engine compilation, instantiation and init. Claude's report at 2026-12-19
  00:30 UTC gives six modules (list, btree, sorted_list, utf8, bigint,
  effects) with byte-identical compile outputs against the corresponding
  Node build in V8, JSC and SpiderMonkey. Self-compilation of stable.f.js
  remains in progress; no subsequent-generation fixpoint demonstrated.
  This is reported work on the experimental stack, not reproduction on
  main. Keep input, head, engine and phase timings for
  each run; report check, emit, validation, compile, instantiate/init,
  execute, output equivalence and subsequent-generation evidence
  separately.
- Claude maintains the compiler PRs. At the main snapshot
  `2984f8486e`, #4742/#4743/#4744 and their earlier prerequisites
  are merged. #4746 (D1) is still open, as are the remaining member
  stack #4763/#4753/#4754/#4747. No D1 activation/merge without Sasha;
  do not re-open its precision design solely because most literals are
  objects. Use a self-compilation profile before tuning it.
- Codex owns R2 (#4760) and R3 (#4773), not the compiler stack.
  Both executable witness PRs are open for review.
  Open PR maintenance comes before starting another step, including
  review bodies and actual thread status, per [SESSION](../../SESSION.md).
  One writer per branch; no blind CI reruns or unnecessary restacks.

### Sequence of engineering work

| Priority / gate | Work | Owner or proposed allocation |
| --- | --- | --- |
| Now | Finish current self-compilation blockers and maintain the open stack; smallest correct generic paths, preserve existing witnesses | Claude |
| Now | Publish and validate R2; investigate optional linear ownership (R3, independent) with accepted/refused witnesses; no new resource syntax without decision | Codex |
| Now, independent | Inventory common runtime/L1 overlap and exact dependencies; plan first unchanged-source lowering witnesses | ChatGPT (design); execution handoff after coordination |
| Now, independent | Refusal inventory and explicit generic-versus-specialized obligations on the compiler fragment; begin with concrete existing witnesses | ChatGPT |
| After working compiler baseline and overlapping stack stabilization | Compile existing common runtime/members through IR and remove duplicated semantics one family at a time | allocate with Sergey, Claude and Codex |
| As required by concrete reuse witnesses | Reuse generic composition machinery; independently prove interface and init/ownership obligations | ChatGPT design; separate implementation claim |
| After stable measurements | Tune D1 precision, local scope preparation, linking/code size, runtime hot paths | choose measured lever with Sasha |

The [reuse task](../../../fjs/todo/reuse-common-runtime-in-ir.md) is the
next high-priority architectural milestone, not permission to rewrite
the current stack. A file-size split, if immediately necessary for
compiler progress, must preserve behavior and not establish another
permanent L1-only linker or a second semantic body unnecessarily.
Discuss the plan with Sergey; no conclusion about his approval before
he answers. Do not mechanically rename L0/L1/L2.

### Integration of existing directions

- **Generic lowering and verification:** adopt the existing spec as
  authority (including failure equivalence and declared identity and
  function-text profiles). Inventory refusal by construct and stage:
  outside fragment, missing implementation, conservative guard, resource
  limit or invariant defect. A supported operation must not merely move
  refusal into initialization or execution. Generic and specialized
  paths are tested separately. Shared operations give a reference for
  later translation validation; mechanized compiler proof waits for
  the stable stage identified in [formal-verification.md](./formal-verification.md).
  No new proof tool, annotation syntax or CI gate approved here.
- **Modularity and providers (B, S6, V3):** reuse motivates a genuine
  linker/interface consumer. Preserve separate identities, representation
  validity, private construction authority and resource obligations.
  An interface signature alone is not representation compatibility.
  The existing [composition boundaries](../../../fjs/ir/todo/composition-boundaries.md),
  [runtime composition](../../../fjs/ir/todo/runtime-composition.md) and
  [abstract construction](../../../fjs/ir/todo/abstract-value-construction.md)
  issues own generic mechanisms; the reuse task owns FJS integration.
  No production Any migration or weakened provenance checks.
- **Resource generalization (C, V4/V5):** R2/R3 are independent witnesses
  against FJS-specific assumptions in IR composition and ownership.
  Finish these even if the FJS semantic path works. Use concrete
  limitations to decide future typed storage, recovery and traversal
  contracts; not a general resource/GC redesign now.
- **No-Rust cleanup and performance:** preserve S3 read/take and recovery
  invariants. N2/N3 (obsolete NaNVM builders/tags) wait for the compiler
  path; trap text remains an independent candidate. Tuples in L1,
  S4 hot-path measurements and other S8 hygiene are not abandoned:
  prefer changes needed by the shared-source witness or measured
  workload; defer unrelated edits to avoid colliding with the compiler.
- **Milestone evidence:** acceptance of a generic shared-runtime path
  is separate from a successful current self-hosting run, and from
  separate compilation of arbitrary modules. Maintain both baseline
  and subsequent self-compilation evidence. No claim of bit-identical
  compiler binaries follows merely from matching program results.

The owner approved the priority, not a specific new abstraction, name,
directory, linking API, or migration patch. Each outcome requiring a
choice goes back to Sasha under SESSION. Preserve existing TODOs and
avoid parallel claims.

## 1. Ground rules for coordination

- **Claim before you work.** Work is tracked in `todo/` files next to the code,
  not GitHub issues. Before starting, check the `todo/` file and every open PR
  (draft or not) touching it. Claim a task by opening a draft PR at once
  (doc/SESSION.md "Claim the task"). One task = one owner at a time.
- **Ask Sasha before starting when alternatives exist.** Present options with a
  recommendation and wait for the pick; do not choose a design silently.
- **Small stacked PRs**, one step each. The repo has
  `delete_branch_on_merge=false`, so GitHub does not retarget a stacked PR when
  its base merges; retarget yourself. Never force-push someone else's branch.
- **Perf matters a lot to Sasha.** Any change on a hot path reports before/after
  timings (doc/sasha-gil/ir/benchmark.md style; noise is ~20%, so time one
  program at a time with `doc/sasha-gil/ir/benchmark.run.mjs`).
- **Stricter checks: refuse over ignore.** A malformed or unexpected input is
  refused with a clear error, never silently accepted.
- **Own tasks, not subsystems.** Nobody owns a subsystem for good. Sasha moves
  tasks between assistants as their quotas run out, so "one owner" in this
  prompt means one owner of a task at a time. Research and review can run
  alongside it.
- **One writer per branch.** Only one assistant pushes to a given branch at a
  time. Review comments are fine from anyone. To change someone else's
  branch, take it over through a handoff.
- **Handoff checklist.** When you pass a task on, write in the PR (or the
  thread):
  1. the todo path, PR, branch and exact head SHA;
  2. what is done and what is still owed;
  3. the validation actually run and its results, plus unresolved review
     comments;
  4. any unpublished local changes (push them, or say they are lost);
  5. the next action and the design decisions still open.
- Docs/notes about this design live under `doc/sasha-gil/ir/` (IR, all backends)
  and `doc/sasha-gil/wasm/` (L0/L1/L2, modular runtime). Code may sit next to a
  note only as `<note>.<role>.<ext>`, cross-referenced from the note.

## 2. Current state (snapshot of 2026-12-12, ~23:00 UTC)

Goal (Sasha, 2026-11-21): a runtime written in the IR itself (NaN-boxing in
f64 per doc/sergey-shandar/nanvm/README.md and doc/sasha-gil/wasm/modular*.md),
emitted straight to WASM, running with no Rust `.wasm`. Roadmap:
doc/sasha-gil/ir/no-rust.md (its "December 9 checkpoint" and budget tables are
now stale), tracker fjs/ir/todo/no-rust.md, step-7 detail in
doc/sasha-gil/ir/host-boundary-inventory.md (decisions D1-D10 all decided) and
doc/sasha-gil/ir/no-rust-programming.md.

Done in the IR (merged): Any scalars, short strings, long strings, paged heap
with recount, IR arrays/objects/join, IR function values, static literals,
short and long bigints with conversions, number formatting/parsing (Ryū),
addressless seals, host-held roots, IR throws in the Heap.

Step 7 stack (on auto-merge into main, in order): #4502 L3 brackets inside
exports → #4504 → #4509 export results stay IR values → #4510 host admits
values into the IR heap → #4511 one bigint limit → #4515 IR functions
borrowed until kept → #4521 import only reached functions (54 → 33 imports)
→ #4523 → #4524 L1 lowered with IR arrays → #4525 bigintLess in IR (31
imports, no `fjs:l1-native` left) → #4528 layout codec in FJS → #4531 one
loader (`fjs/ir/l0/host/load.mjs`) → #4532 programs and demos run on the
JavaScript (counting) host, inputs admitted (`loadAdmitting`) → #4533 NaNVM
host, its differential test and the CI `nanvm-l0-wasm` build removed.

In flight (step 7e5, owned by the step-7 thread, see §3): #4549 every host
callee answer is copied into the IR; #4550 long bigints admitted at entry and
read in place. Next in that thread, 7e5c: a function inside a call result is
tied to the function that answered it; then the bigint/String/Units/Containers
fallbacks for NaNVM values are removed.

What stays by design (D9): `Ref.dup_ref`/`drop_ref` and `Functions.call`/
`length`/`text` for **host** functions only. The Rust crate `nanvm/l0-wasm`
(and `nanvm/lib/src/l0`) is still in the repo; deleting it is Sasha's call.

Latest timings (benchmark.md "After admission at entry", counting host):
readFields 1.66 ms vs JS 31.7 µs; callMany 3.82 ms (3× NaNVM's old 1.09 ms;
JS 3.2 µs); shortOps 1.02 ms vs 34 µs; repeat 95 µs vs 5 µs; longArray 63 µs
vs 4.7 µs; bigSum 173 µs vs 6.6 µs. Demos: sort 305 ms, Collatz 29 ms on the
JS host (plain JS measured earlier: sort ~125 ms, Collatz ~17 ms).

## 3. The boundary: do not touch (tasks the step-7 thread holds now, until 7e5 merges)

Until 7e5 has merged, leave these alone, and do not open competing PRs:

- Branches `claude/project-thread-o0hh9r-*` and PRs #4502-#4533, #4549, #4550
  and whatever stacks on #4550 (7e5c).
- The crossing and fallback code: `nanvm_*` helpers and `linkCrossing` in
  `fjs/ir/runtime/{containers,functions,bigint}/module.f.js` and
  `fjs/ir/from_fast/link/`, String/Units/Words/Containers fallbacks for NaNVM
  values, admission (`admitHostObjects`, `deepAdmitOf`, `fns.admit`) and the
  readers in `fjs/ir/host/js/module.mjs` and `load.mjs`.
- The goldens these change: `fjs/ir/benchmark/proof.mjs` (`imports`,
  budgets), from_fast program/crossing proofs, WAT goldens.

You may read these freely and write notes that cite them. If your work needs a
change there, message Sasha instead of editing.

Other tasks held elsewhere right now (task ownership, not subsystems):
`nanvm/lib/` (Rust VM, Sergey's Rust codegen track; e.g. #4540, #4546), except `nanvm/lib/src/l0`, which S7 deletes;
website/docs PRs by Trinidadec; ChatGPT's representation stack (#4481-#4485
inside #4548, #4501 → #4506); Codex's V1 experiment #4488 (stacked on the
`chatgpt/ir-representation-review` branch) and #4494 (long-string proof, ready
but reported not mergeable: its executor resolves that).

ChatGPT's original N4 investigation (representation compatibility and
crossings between IR, Rust and JS providers) is cancelled in its old form:
7e5 makes most of it obsolete. Its useful parts go into S6, a review of the
final host-function boundary, and an independent review of ownership and
recovery contracts after 7e5. ChatGPT does not edit the files in this section.

## 4. Work streams after step 7

Ordering legend: **[after 7e5]** waits for 7e5 to merge; **[now]** can start in
parallel today; **[decision]** needs Sasha's pick before code.

### S1. Exit test and roadmap refresh [after 7e5] (docs + proofs, small)
Run no-rust.md's exit test on main: load and run the default programs with no
Rust module; check init, host values both ways, callbacks, throws, recovery;
every remaining import provided by the documented loader/host contract.
Re-record the budget table (start-up, admission, export call, result
conversion separately) and replace the stale December 9 checkpoint. Close
the done boxes in fjs/ir/todo/no-rust.md, answer its open question 1 (NaNVM
as a differential host ended with #4533, unless Sasha says otherwise).
Record the S4 performance baseline in the same pass, before S2 changes code.
Blocks S2's planning; one task owner at a time.

### S2. Remove the temporary forks [after 7e5; first, decision 1] (largest; serial)
After 7e5c no default program needs NaNVM values, so the dual paths can go:
1. Opt-out flags `containers: false` and `functions: false` (~26 sites in
   fjs/ir): their stand-in goldens and the unlinked lowering that still uses
   L0 Containers builders. Known to be big; split per flag.
2. `linkCrossing`, park/copy paths, `nanvm_made*`/`nanvm_item`/`nanvm_bigint`
   and fjs/ir/todo/deep-crossing.md (deleted with them).
3. `withHeap` and the mixed String surface (form-2 NaNVM strings, L0 String
   rows, `from_unit` never overridden), number rows' `withHeap` wiring task in
   number-rows-in-ir.md.
4. NaNVM kind nibbles 4-8 in the IR's box layout, if nothing produces them.
Strictly serial, one writer at a time (it rewrites the same link/runtime files
and goldens). Each step keeps `benchmark/proof.mjs` green and reports timings
against the S1 baseline: simplification is no excuse for a regression.

### S3. A host contract of its own [after S2 step 1]
The JS host is still the "counting host" with NaNVM-named imports. Define the
minimal platform host: memory, table, `data_base`/`table_base`, trap text,
plus host-function handles (Ref dup/drop, Functions call/length/text) only.
The contract states resource identity, ownership transfer, borrowing,
duplication, release, callback lifetime and recovery. A smaller import list
alone is not a complete contract. Contract and renaming are separate PRs:
rename (interfaces, `count` → a JS host) only once the contract is stable
(decision 4). Independently [now]: fjs/ir/host/js/todo/
counting-state-in-fjs.md (move the host's rules into FJS, AGENTS §3 "thin
.mjs"); coordinate with the step-7 thread since it edits the same file.
S3 shares files with S2, so the S2 task owner is the natural owner of S3.

### S4. Performance [measure now; each lever needs Sasha's pick] (decisions 1, 5)
Sasha weighs this heavily. Measure first, one PR per lever. Report source
operation counts, generated WAT/WASM instructions and size, and real timings
separately; none replaces another. Provisional order (measurements decide):
1. Host-call overhead, chiefly `callMany` (3× slower than NaNVM was; D1 said
   "improve speed later"): the args array read through exported functions.
2. Admission cost and admit-once root-held reuse of host values (D9, only
   proposed) and long bigints (bigint-in-ir.md open question).
3. Scalar operations, classification and needless ownership operations:
   inline hints for Any scalars (sumTo -40% measured), the drop-hook design
   (sumToAny -50%), inline-decisions.md (PGO).
4. String representation and heap layout: short-strings.md S5 (measure the
   decode share first), one byte per unit ([declared-shapes.md, step 8](./declared-shapes.md#steps)),
   line-heap.md.
Target: the gap to plain JS on readFields/shortOps/repeat/sort. A lever whose
code touches a file S2 has not finished with waits for that S2 step; a lever
on a file S2 does not touch may go ahead once Sasha picks it. Do not
optimize code that S2 is about to delete.

### S5. Collatz and demos without Rust [now] (small)
fjs/nanvm/demos/collatz/todo/runtime-in-ir.md (Sergey/Cursor) asks for
Collatz with only platform services and a browser route without NaNVM. After
#4532 the demo page runs on the JS host: verify the emitted imports and
close the todo. No import-budget extension for the demos (decision 6).

### S6. Representation ownership (roadmap 7e6) [now, design docs only]
Broader than naming the NaN-box constants. ChatGPT owns the S6 design task;
Sasha picks the implementation direction (decision 9). The aim is that the generic IR does not trade NaNVM coupling for
FunctionalScript-specific coupling.
- **S6a. Authoritative definitions and their consumers:** runtime
  constructors and projections, compiler checking and lowering, logical
  classification, resource dispatch, static literal emission, host encoding
  and decoding, external ABI. Separate the transitional architecture from
  the one after S2; refresh the inventory after S2. The historical N1/N2
  inventory is evidence, not the ABI spec.
- **S6b. Runtime knowledge out of the IR checker:** today `fjs/ir/check`
  imports String pack patterns and BigInt box constants
  (abstract-value-construction.md). Compare the smallest mechanisms: generic
  checked construction inside existing sealed types, pure packed
  representations, encoded sums, scoped representation/resource authority.
  No new language mechanism for symmetry alone.
- **S6c. Independent composition:** Number, String, BigInt etc. define their
  representations independently and Any composes the chosen ones. Establish
  nominal identity, carrier compatibility, disjointness of encodings,
  validity of injection and narrowing, preserved resource obligations,
  provider compatibility at external boundaries. Clients never build values
  from raw bits. Prove on independent protocol types before migrating Any.
- **S6d. Classifier generation:** N2 modelled the historical envelopes (90
  mask/value cubes, 4,005 pairwise disjointness checks, no overlaps); N3
  (outside the repo, recorded in #4506, no WASM timings) found generic
  mask/value trees much smaller than single-bit trees (18/9 vs 100/17 nodes/
  depth on the combined envelope). Recommended: generate classifiers only
  for small independent encoded sums, keep today's `Any.kind` as the
  migration and performance baseline, symbolic agreement checks, no
  classifier DSL or general solver unless experiments need one; redo after S2.
- **S6e. Classification is not ownership:** logical kind, physical validity,
  resource liveness and permission to consume an owner are separate
  judgments (a String kind does not license reading a short-string field;
  matching a token's bits does not create an owner). Keep R1-R5 (durable
  external retention, revocable computation roots, counted acyclic
  ownership, explicit external release). Do not drop checked-provider
  validation because a classifier result is predictable.
- **S6f. Integration:** one design proposal pulling together
  abstract-value-construction.md, runtime-composition.md C3-C5,
  runtime-contracts.md, resource-contracts.md, composition-boundaries.md and
  the F1-F8 / N1-N3 research: few alternatives, explicit trust boundaries,
  implementation costs (including run-time cost: a check that runs in
  emitted code is a perf change, see S4), and evidence. Sasha picks the
  direction before any production change.

PR housekeeping for S6 (decision 7, subject to normal merge requirements):
merge #4548; #4481 closes as merged by it; close #4482-#4485 and #4500 with
a link to #4548; retarget #4501 to main, with ChatGPT adding its check
script as a companion file (`<note>.<role>.<ext>`); #4506 stays stacked on
#4501; leave #4488 untouched until Codex brings its code. Keep both
`chatgpt/` branches. These stay design proposals and research evidence,
not approved contracts.

### S6x. Representation experiments V1-V5 [V1 now, decision 10; V2-V5 each need Sasha]
Codex's #4488 (head b89fb3c6) so far holds docs and the todo claim; the
executable V1 and its validation report are not published yet. V1 is a
compiler-side experiment independent of 7e5 and S2, so it may run now,
provided it keeps out of the §3 files and the runtime goldens. Gates:
V1 checked constructors vs separate Packed types vs representation-indexed
products; V2 pure encoded sums with narrowing through `match`; V3 composing
independently defined opaque representations; V4 independent resource
ownership (linear and counted); V5 typed storage, initialization, relocation
and recovery. Gates, not a commitment: stop at the smaller design if the
evidence says it is enough.

### S7. Delete the Rust L0 crate [now, decision 2] (small)
Delete `nanvm/l0-wasm` and `nanvm/lib/src/l0` (its ABI, used only by it),
with the `Cargo.toml` workspace entry, `fjs/ci/cache/inputs/module.f.js`
and `nanvm/lib/todo/l0-interface.md`. Sasha decided: Sergey works on other
things, and everything WASM is ours. Run `cargo test`, `cargo clippy -- -D
warnings`, `cargo fmt -- --check` and `npm run gen`.

Order: wait until #4533 and Sergey's #4540 have merged. #4540 still edits
`nanvm/l0-wasm/src/lib.rs`, every file of `nanvm/lib/src/l0/` and
`vm/any/inspection_test.rs`, so an earlier deletion would leave his branch
with modify/delete conflicts. The FAST → Rust → NaNVM path does not use
either. Then two PRs: first the crate `nanvm/l0-wasm` (workspace entry, CI
cache input, demo/CI references); then `nanvm/lib/src/l0` with `pub mod
l0` and its one test in `inspection_test.rs`, with Sergey asked to review.
If #4540 stays open long, tell Sergey he no longer needs to maintain these
files.

### S8. Debt and hygiene [now, any order, low conflict]
- Two import-budget proofs still record calls with `.add`: rewrite them in a
  PR of their own (decision 8). No AGENTS.md exception by precedent.
- bigint-in-ir.md: split bigint rows out of Any into their own module
  (Sasha's 2026-12-06 ask); share decimal digit loops.
- engine-runs.md, todo/host-proofs-for-effects-only.md,
  printed-interfaces-pinned-once.md, term-children-once.md,
  call-and-call-ref-once.md, shared-stage-facts.md, closed-named.md,
  addressless-pack-edges.md; doc/sasha-gil/ir/TODO_DESIGN.md leftovers.
Avoid files listed in §3 while 7e5 is open.

### Dependency summary
S1 (with the S4 baseline) → S2 (serial) → S3 contract → S3 rename. S4
measurement, S5, S6 docs, V1 and S8 can run in parallel now. S4 code waits
per file for S2. S7 waits for #4533 and #4540 to merge.

### First allocation (tasks, not subsystems; Sasha reassigns freely)
- Claude: finish 7e5, then S1, S2, S3 and S7.
- ChatGPT: S6 design and PR consolidation, independent architecture review,
  review of V1 once published, the post-7e5 ownership/recovery review.
- Codex: publish V1 with its evidence, finish its runtime-composition proof,
  later gates once approved.
- Cursor: S4 measurement and approved levers, or tasks handed off when
  another assistant runs out of quota.
- Anyone: S5 and S8, by claim.

## 5. How to run checks, and known traps

- Scoped checks only (AGENTS.md): Markdown needs nothing. FJS/TS: `tsc`, then
  `cd <dir> && npm start test`; new/changed module coverage must be 100%:
  `node --test --experimental-test-coverage --test-coverage-include=module.f.js
  <root>/fjs/emergent_testing/one.mjs` from the module dir. Stacked PRs' CI
  coverage runs get cancelled, so run it locally.
- Host proofs (`proof.mjs`) run only under
  `node --test fjs/emergent_testing/js-only.mjs` (~15 min full).
- `npm start compile` from the root checks every `.f.js` (e.g. prohibited
  property names such as `entries`); `fjs-preview t` does not.
- `tsc` is not a repo dependency, and `npx tsc` fetches the wrong one: install
  `typescript@7.0.2` separately. Node must match `fjs/ci/config/module.f.js`
  (26.x); in cloud containers mise.run may be blocked, use the nodejs.org
  tarball.
- FJS compiler limits: no `Array.from`, no `.forEach`, no unary `+`; computed
  index must be `a[Number(i)]`; no try/catch, no regex, no mutation (`.push`,
  `Map#set`, index assignment); annotate literal `const x = [...]` with JSDoc
  (reviewers flag them). No `.f.mjs`. No text-matching (regex) checks anywhere.
- A host proof proves an effect and nothing else; no business logic in `.mjs`.
- IR checker: narrows only single comparisons on `let` vars; `sub` of indexes
  is signed (bit ops refuse signed ranges; narrow with `lt(d, 0)`); integer
  `div`/`rem` only when the divisor range excludes 0.
- Hosts: every site that runs host callees or reads results must call
  `h.bind?.(exports)`; a program's export list must keep `any.*`/`heap.*`;
  golden text of `print()` must pass `exports: []`. Tests of throws need bind.
- Counting host `read_words` is quadratic: never round-trip a 2^14-word bigint.
- WAT golden regeneration: use a function replacement in `String.replace`
  (WAT text has `$`). `gen.*` files are generated: run `npm run gen`, also to
  resolve CI yaml merge conflicts.
- `gh api -F body=@file` with an empty file blanks a PR body.
- Never switch branches in a tree while a background suite runs in it.

## 6. Decisions (Sasha, 2026-12-12)

Sasha answered each one on 2026-12-12. A later change is recorded here with
its date.

| # | Decision | Outcome |
| --- | --- | --- |
| 1 | S2 vs S4 after 7e5 | S2 first: no optimizing of code that is about to be deleted. S4 measures now; a picked lever on files S2 does not touch may land |
| 2 | `nanvm/l0-wasm` + `nanvm/lib/src/l0` | Delete them (S7). Sergey works on other things; everything WASM is ours |
| 3 | NaNVM as a differential test host | Closed; independent semantic tests stay, on the JS host |
| 4 | Rename the NaNVM-named imports and the counting host | After the S3 minimal contract, as a separate PR |
| 5 | Perf lever order | Host calls, admission, scalars and ownership, then strings; measure first |
| 6 | Collatz milestone | Verify the imports and close the todo; no import-budget extension |
| 7 | Representation PRs | The S6 housekeeping above |
| 8 | `.add` in import-budget proofs | Rewrite them in a separate PR |
| 9 | S6 | ChatGPT owns the design; Sasha picks the implementation direction |
| 10 | V1 | Now, outside the §3 files and the runtime goldens; V2-V5 each need approval |

**Not covered by these:** V2-V5, production changes to the representation,
any individual perf lever. Anything with alternatives still goes to Sasha
first.
