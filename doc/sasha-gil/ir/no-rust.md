# A runtime with no Rust: what is left, and in what order

2026-12-17. The runtime milestone is reached: a program emitted from the
IR runs with no Rust module. The exit test was first run on 2026-12-13,
after no-Rust step 7 (#4509 to #4555), and
[run again on 2026-12-17](#december-17-the-exit-test-after-s3), after S2
and S3 of [after-step-7.md](./after-step-7.md). Sections from the
2026-12-07 plan that are now history say so. What comes after the runtime
milestone (cleanup, the compiler through WASM, self-hosting) is
[after the runtime milestone](#after-the-runtime-milestone).

## December 17: the exit test after S3

Run on
[main at e11a4368](https://github.com/functionalscript/functionalscript/tree/e11a4368)
(after #4711), with node 26.15.0, by the `exit`, `exitBoundary`, `budget`,
`imports` and `l1Builders` entries of
[`fjs/ir/benchmark/proof.mjs`](../../../fjs/ir/benchmark/proof.mjs). All five pass.

- **A program imports only the host's contract.** After S3 (#4688,
  #4689, #4691, #4694) and the rename (#4603), a benchmark program imports
  module `fjs:host`: `memory`, `table`, `data_base`, `table_base` and the
  function rows it reaches (`fn_dup`, `fn_drop`, `fn_length`, `fn_call`,
  `fn_text`), as [host-contract.md](./host-contract.md) §3 lists them.
  No `fjs:l0` row of the L0 view and no `fjs:l1-native` row is imported,
  and the loader offers neither to a program.
- **The budget is unchanged.** Start-up, admission, result read and a
  taken throw call nothing of the host's; `callMany` calls `fn_call`, its
  host callee.
- **L1's bodies use no builder of the L0 view** (`l1Builders`).
- **The production host makes no cells of kinds 4-7** (S3): host strings,
  bigints, arrays and objects are admitted into the IR heap; only the
  host's functions are cells (kind 8). `make_string`, the Words rows,
  the Containers builders and cells of kinds 4-7 are the
  [test host](../../../fjs/ir/host/js/test/module.mjs)'s, for unit proofs of
  runtime modules (C1, option A).

The section below is the first run, kept as it was.

## December 13: the exit test

History: the names below are those before the rename (#4603).

Run on `main` at `cff4619f27` by the `exit` and `exitBoundary` entries of
[`fjs/ir/benchmark/proof.mjs`](../../../fjs/ir/benchmark/proof.mjs), as a
host proof (`node --test fjs/emergent_testing/js-only.mjs`). No Rust
module exists in the run: NaNVM's `.wasm` host was deleted in #4533, and
every program loads through the JavaScript
[loader](../../../fjs/ir/l0/host/load.mjs) on the counting host.

- **Every import is the documented host's.** Each benchmark program's
  module imports only `fjs:l0` names, and each is one the counting host
  provides (`memory`, `table`, `data_base`, `table_base` and the 18 L0
  functions a program can reach). No `fjs:l1-native` import is left.
- **Each phase calls only what its budget lists.** The proof refuses
  every L0 import of the module, then lets one phase's names through:

  | Phase | L0 calls |
  | --- | --- |
  | Start-up (`init`, first strings) | none |
  | Admission of the arguments | none |
  | Export call | none, except `callMany`: `call` (its host callee) |
  | Result read and release | none |
  | A thrown value taken by the host | none since S2 step 1 (the host reads the IR's value; it called `make_string` on 2026-12-13) |

- **Host values both ways, callbacks, throws and recovery.** A host
  function passed into the IR is called back (`apply`, through `call`);
  an IR closure read by the host is kept and called from JavaScript; a
  throw in the IR reaches the host as a trap with `has_thrown()`, the
  host reads the thrown `TypeError`, recovers, and the kept closure still
  answers. The host then releases it.

The two calls left are host capabilities, not Rust: `call` runs a
function of the host's, and `make_string` is the last crossing maker,
which [S2](./after-step-7.md) deletes with the mixed String surface (S2
step 1 took it out of a throw: the host now reads the IR's thrown value;
step 2a deleted `linkCrossing`, step 2b Any's `nanvm_*` paths). The timings of
the same revision are the
[S4 baseline in benchmark.md](./benchmark.md#baseline-after-no-rust-7e5-s1-main-at-cff4619f27).

## Summary

- **The goal is set.** The owner chose a runtime written in the IR itself
  on 2026-11-21 ([runtime-in-ir.md](./runtime-in-ir.md)). This note is the
  roadmap and the import budget that measures distance to it.
- **Done in the IR:** Any (scalars), short strings, long strings in the IR
  heap (H3a–H3e), the bump arenas and the paged heap (H4a–H4e), IR arrays /
  objects / `join` (step 2), IR function values and `callLocal` (step 3),
  static / short string literals with an empty start-up budget (step 4,
  #4315), and short / long IR bigint arithmetic plus conversions (step 6 so
  far; #4355). Numeric loops, string-only loops, IR container loops and local
  function calls call nothing of NaNVM's while they run.
- **No Rust is left in a run (step 7, 2026-12-13).** Host calls pass
  the IR's argument array, throws and brackets are the IR heap's, the
  JavaScript loader supplies memory, table and trap text, host inputs
  and host callee answers are copied into the IR, and NaNVM's `.wasm`
  host is gone. See [the exit test](#december-13-the-exit-test).
- **What is left is host capability:** calls and counts of the host's
  functions (`fn_call`, `fn_dup`, `fn_drop`, `fn_same`, `fn_length`,
  `fn_text`). The temporary forks went in S2; S3 gave the host a contract
  of its own, and `make_string` with cells of kinds 4-7 now lives only in
  the test host.
- **The import budget makes the distance measurable.** A host proof runs
  the benchmark programs on the counting host, records which functions of
  NaNVM each one calls, and refuses both a new call and a budget entry
  that is no longer called, so the budget only shrinks.
- **Next.** No Rust is left to remove from the runtime. Cleanup of
  NaNVM-shaped code and the compiler through WASM are separate
  milestones ([after the runtime milestone](#after-the-runtime-milestone)).

## The goal

A program emitted from the IR runs with no NaNVM: its loader instantiates
it on a memory, a table and a JavaScript host of a few functions (the
brackets of a call and a trap's text), and no `.wasm` built from Rust. The
import budget of every benchmark program is empty, and so is the budget
of the module's start-up.

NaNVM itself is not removed by this goal. It stays a VM of its own. It
no longer runs as a second host in the IR's tests: that differential run
ended with #4533 ([open question 1](#open-questions)).

## Classes

| Class | Meaning |
| --- | --- |
| **Hard** | The runtime cannot correctly run today's default programs without this NaNVM (or NaNVM-shaped ABI) surface |
| **Temporary fork** | Dual path kept on purpose while both heaps / hosts coexist; retire with step 7 or when the last consumer vanishes. Do not over-invest in cleaning these before step 7 |
| **Test / demo** | Dual-host proofs, NaNVM `.wasm` harness, budget measurement |
| **Doc / todo** | Trackers and design notes |

Measurable ground truth for "how much Rust is left" is
[`fjs/ir/benchmark/proof.mjs`](../../../fjs/ir/benchmark/proof.mjs) at the
revision under test.

## What a program still takes from Rust

Each row is a group of NaNVM's imports that a linked program may still
need, as [`fjs/ir/l0`](../../../fjs/ir/l0/module.f.js) and
[`fjs/ir/native`](../../../fjs/ir/native/module.f.js) declare them, with
its class and the work that removes it. Rows marked done (step 7) are
kept so the links from older notes still land.

| Group | Imports / surface | Class | Why it remains | Removes it |
| --- | --- | --- | --- | --- |
| Host objects | `find`, `item` on a host value | Done (step 7) | Host arrays and objects are deep-copied into the IR at entry (7c2a, #4510; `loadAdmitting`), so no container read reaches the host | — |
| Host call + arg array | `call` (`fn_call` since #4603), `dup_ref`, `drop_ref` | Host capability | `callMany`'s callee is the host's; since 7b1 (#4472) it reads the IR's argument array through exported runtime functions, so no NaNVM array is built | Stays: a host function is the host's |
| Host / NaNVM function reads | `frame`, `text`, `length`, `make_function` | Done (step 7) | IR functions are read by the host as borrowed wrappers and kept with a root (7c2b, #4515); host callee answers holding an IR function are tied to the function that answered (7e5c1, #4552) | — |
| Throw + brackets | `throw`, `has_thrown` / `thrown`, `enter` / `leave` / `recover` | Done (step 7) | Thrown values live in the IR heap (7b3, #4480); brackets are inside the exports (L3, #4502). The host takes a thrown value as the IR's and reads it (S2 step 1) | — |
| Crossing makers | `Units.make_string` | Done (S3) | Every value a program meets is the IR's since 7e5; `linkCrossing` went in S2 step 2a, and the `nanvm_*` park / copy paths, the kept copy at `+8`, Functions' second entry and the host's crossing readers (`host_item`, `host_value`, `host_crossed`) in S2 step 2b: the host reads every value of the IR in place. No default program reaches `make_string` (string literals are static strings since step 4) | — (S3: only the test host has it) |
| BigInt residual | `Words.make_bigint` | Done (S2 step 2b) | No row calls it since `nanvm_bigint` went in S2 step 2b. Every bigint result stays the IR's: an export answers it as it is, and the host reads a short or long one in place (`bigSum` empty); IR÷0 / rem-0 throw in the IR through `Functions.throw`, with no Native call; host bigints are admitted once at entry (no-Rust 7e5) and every row reads only bigints of the IR, so `bigint_admit` and L0 `BigInt.length` are gone ([bigint/module.f.js](../../../fjs/ir/runtime/bigint/module.f.js)) | — |
| Number rows | `numberRemainder`, `numberShiftRight`, `numberAnd`, `numberToString`, `stringToNumber` | Done (step 5) | In the IR since #4386, #4396, #4405, #4406, #4413, #4416; no `fjs:l1-native` import is left (7d4, #4525) | — |
| Ref | `dup_ref`, `drop_ref`, `same_ref` (`fn_dup`, `fn_drop`, `fn_same` since #4603); `kind_ref` (test host) | Host capability | Counts of host functions only (no NaNVM handle is left); IR refs (9–13) go to Heap | Stays while host functions are host cells |
| Memory / loader | `memory`, `data_base`, `table`, `table_base` | Done (step 7) | The JavaScript loader supplies them ([load.mjs](../../../fjs/ir/l0/host/load.mjs), 7e); trap text is the host's | — |
| Shared NaN-box layout | NaN-box nibbles, short strings, short bigints | Done (step 7, D7; S3) | The IR modules are authoritative; hosts read their exported constants | — |
| `withHeap` + String | `linkString` after `linkAny`; L0 String's `make_string` is under Crossing | Done (S2 step 3) | Since no-Rust 7e5c3 every string a program holds is the IR's: the IR heap String module exports `length` / `unit` / `from_unit` / `concat` / `substring`, `linkString` redirects each of them (`from_unit` too), and no row falls back to L0's String; a string of the host's, or of NaNVM's form, is misuse ([string/heap.f.js](../../../fjs/ir/runtime/string/heap.f.js)). S2 step 3 removed the strings-only Any (`withHeap`) from the program composition: every program links the Any of `functions`; String's heap module still takes its own hooks from it | — |
| `linkCrossing` | pipeline after `linkHeap` | Gone | S2 step 2a deleted it: nothing a default program calls takes or answers a value of NaNVM's | Done |
| Opt-out flags | `containers: false`, `functions: false` | Done (S2 step 1) | Both removed: every module lowered over a runtime builds its containers and function values in the IR heap; a module with no L1 runs after `linkAlone` | — |
| Budget proofs | `benchmark/proof.mjs` (budget, `exit`, `exitBoundary`), crossing / containers / functions / bigint host proofs | Test / demo | The counting host is the only host; the NaNVM differential run ended with #4533 | Stay as regression checks |
| Trackers | this note, step todos | Doc / todo | Roadmap and checklists; the runtime tracker `fjs/ir/todo/no-rust.md` closed on 2026-12-17 | Updated as steps land |

Already off NaNVM for default programs (keep the todos; do not re-open as
blockers): IR containers for program-built arrays / objects (`longArray`
empty), IR function values (`callLocal` empty), static / short string
literals (start-up empty at the baseline), IR bigint arith for IR operands
(`bigSum` empty — never-cross short export).

## The import budget

[`fjs/ir/benchmark/proof.mjs`](../../../fjs/ir/benchmark/proof.mjs) lowers
the [benchmark programs](../../../fjs/ir/benchmark/programs.f.js) as
[benchmark.md](./benchmark.md) does, links them as a program is linked by
default (Any and String in the IR, the release paged heap, short strings of
emit B, containers and functions in the IR), and runs each on the counting
host, whose imports carry NaNVM's names. It records the imports called
while the module starts and those a call of each program makes, and
compares both with a budget written in the proof. A call outside the
budget fails, and so does a budget entry that the program no longer calls,
so the change that removes a call also removes it from the budget.

The budget at `main` `cff4619f27` (the exit test above splits it by
phase):

| Program | L0 calls |
| --- | --- |
| (start-up) | none |
| `sumTo`, `sumToAny`, `fib`, `shortOps`, `repeat`, `callLocal`, `longArray`, `readFields`, `bigSum` | none |
| `callMany` | `call` |

It records names, not counts: a count changes with every lowering lever,
and the timings in benchmark.md already show the cost. Since 7d1 (#4521)
the emitter imports only the functions a program reaches, and the
`imports` entry of the proof pins the import section as well.

## The order

The original step numbers are stable so the implementation notes can link here. Each step may take several PRs.

### Done

1. **H4b–H4e: the paged heap, the recount and the debug tags**, as
   [h4.md](./h4.md) decides them. Budget: no change of its own; it made
   containers safe.
2. **Containers in the IR heap**
   ([heap-containers.md](../../../fjs/ir/todo/heap-containers.md),
   [containers.md](./containers.md)). Program-built arrays / objects /
   `join` live in the IR; `longArray`'s budget is empty. Host objects at
   entry remain NaNVM's (follow-up below).
3. **Function values in the IR**
   ([functions-in-ir.md](../../../fjs/ir/todo/functions-in-ir.md),
   [functions.md](./functions.md)). `callLocal` is empty; NaNVM's brackets
   of a call and its `throw` stay until step 7. `callMany` keeps `call`,
   the `Ref` rows of its host function, and the container rows that copy
   IR arguments into NaNVM's array for that call, all until step 7.
4. **Literals in the IR** (#4315; the `s` bit and static layout in
   [runtime-in-ir.md](./runtime-in-ir.md#open-questions)). Short literals
   are short boxes; longer ones are static UTF-16 blocks. Budget: start-up
   empty.
5. **BigInt in the IR (partial)**
   ([bigint-in-ir.md](../../../fjs/ir/todo/bigint-in-ir.md),
   [bigint.md](./bigint.md)). Short and long IR arith for IR operands are
   in; `bigSum` empty via never-cross short export.
   Conversions merged in #4355. See the projections below for the remaining budget and step 5 (number rows).
6. **Seal / `addressless`** ([addressless.md](./addressless.md)) A1–A5.
   Closed the 16-bit code-unit trust hole (`CodeUnit` brand + String
   short-box and short-BigInt pack seals). Checker / IR spelling; not a
   Rust-call removal. Parked pack/mark edges:
   [addressless-pack-edges.md](../../../fjs/ir/todo/addressless-pack-edges.md).

### Remaining (preference order)

#### What changes when the pending work lands (2026-12-07, history)

Landed with step 7; kept as the plan of record. The baseline it speaks of
was pinned to `fc311d9d1e`. These projections assume
the listed PRs land together. Re-run the [budget proof](../../../fjs/ir/benchmark/proof.mjs)
on the combined revision before replacing the baseline. Check its default
and optional configurations separately. Record admission, initialization,
the export call and result conversion separately when locating a dependency.

- **Checker.** [Addressless packs](./addressless.md) and #4380 are in the
  baseline. #4381 adds proofs. [Refinement](./comparison-refinement.md)
  cannot synthesize a code-unit brand from a small interval. This closes
  a representation issue without changing the call budget.
- **Objects.** #4383 copies plain objects at entry, recursively for nested
  objects. Expect an empty `readFields` call budget after admission.
  Host arrays still use NaNVM. Identity across separate admissions and
  deep traversal remain [container follow-ups](./containers.md).
- **Bigints.** #4384 keeps short results in IR on export, so expect
  `bigSum` to become empty. Arguments, callbacks and nested values may
  still need `make_bigint`. #4385 routes division and remainder by zero
  through `Functions.throw` with a RangeError. #4395 admits host words
  per use, reads the length and needs scratch space. Values over 2^14
  words still have a Native path. Check these cases independently of
  `bigSum` against the [bigint design](./bigint.md).
- **Numbers.** #4386 and #4396 cover remainder and the two bit operations.
  #4405 formats integral magnitudes through 2^53. #4406 handles trimmed
  empty input, Infinity and decimal integers of up to 15 digits. The
  benchmark does not exercise all the remaining conversions.

Expect start-up and previously empty rows to stay empty. The remaining
default row should be `callMany`, with `l0.begin_array`, `l0.push`,
`l0.seal`, `l0.call`, `l0.dup_ref` and `l0.drop_ref`. An empty row
describes the calls observed for that input. An emitted module can still
require imports at instantiation, and an untested branch can still call
them.

#### Two independent starting points

1. **Verify [number conversion](../../../fjs/ir/todo/number-rows-in-ir.md)
   on the default path (step 5).** Implementation landed in #4413 and #4416; combined verification remains. The owner approved the Ryū choice
   proposed in #4407. #4413 implements formatting. Check shortest digits,
   halfway cases, subnormals, signed zero, infinities, NaN and the two
   ECMAScript notation boundaries. Compare spelling with JavaScript.
   Round-trip alone would accept unnecessarily long strings.

   Verify parsing separately. Cover decimal fractions, exponents,
   long significands, binary, octal and hexadecimal integers, invalid
   input, underflow and overflow. Compare with `Number(s)` including
   the sign of zero. Exercise both directions with the corresponding
   Native fallback disabled. Keep the existing integer paths.
2. **Share the loader (L1 in this plan).** Follow
   [one-loader.md](../../../fjs/ir/l0/host/todo/one-loader.md) for the
   layout codec and shared load and run operations. Preserve the existing
   hosts while consolidating instantiation, optional `init` and `keep`.
   Verify literal data, table offsets and the eight-byte scratch reservation
   when the Words interface requires it. This changes who owns setup and
   need not change any call count.

#### Retire NaNVM from default programs (step 7)

The loader labels L1 through L3 below describe migration steps. The
runtime layers called L0 and L1 keep their existing meaning.

1. **L2, loader resources.** Let the JavaScript loader provide memory,
   table, eight-byte-aligned `data_base`, reservation and trap text.
   Instantiate a program with data and indirect calls without loading
   Rust WASM. Document which imports remain for host capabilities.
2. **7a, inventory the remaining consumers.** For each crossing, record
   its producer, consumer, owner and release on normal return and throw.
   Include host function reads and creation, long bigints, host arrays,
   nested values and callbacks. Resolve oversize bigint behavior and
   residual length reads before removing their providers. Compare the
   actual imports of emitted modules with the observed budget. Done as an
   investigation in [host-boundary-inventory.md](./host-boundary-inventory.md)
   (2026-12-10); D1–D10 are decided.
3. **7b, host calls and throws.** Specify argument lifetime and return
   ownership at the [function boundary](./functions.md). Pass arguments
   without building a NaNVM array. Hold a thrown value in an IR heap root
   until the host takes it. Prove nested calls, a throw during a callback,
   recovery and a subsequent successful call. Require an empty default
   `callMany` NaNVM budget while still invoking the host callback.
4. **L3, heap brackets.** Design this together with 7b. Switch
   `enter`, `leave`, `note_throw` and `recover` to heap-only accounting
   once no live NaNVM handle depends on the old brackets. Check the
   [heap recovery invariants](./h4.md) with a rooted constant surviving
   a throw and unreachable blocks reclaimed.
5. **7c and 7d, remove compatibility paths.** As each last consumer
   disappears, delete its crossing makers, parking operations,
   `nanvm_*` helpers, form-2 strings and `linkCrossing`. Remove Ref
   dependencies from default programs. Keep mixed strings and
   `withHeap` intact until this point. Avoid a separate migration of
   number and bigint rows into the temporary `containers: false` path.
6. **7e, settle representation ownership.** Identify the authoritative
   NaN-box definitions and decide whether to keep NaNVM as an optional
   differential host. If retained, test agreement at the adapter boundary.

**Exit test** (run 2026-12-13, [result](#december-13-the-exit-test)).
Load and run the default programs with no Rust module
available. Check initialization, host values in both directions, callbacks,
exceptions and recovery. Verify that every remaining import is provided
by the documented loader or host contract. Keep the budget proof as a
regression check. General pruning of unused imports can wait unless an
unused dependency itself prevents standalone instantiation.

### The Collatz milestone, postponed

The perf demo's Collatz program (#4241) is close to running with no Rust:
with #4242, a run calls only `numberToString` a few times and string work
that steps 4 and 5 remove. The owner postponed it on 2026-12-04, since it
touches none of the programs that are slow today.

## Later

- **Import only what is reached.** Done in 7d1 (#4521).
- **Programs outside the benchmark.** The perf demos (Collatz and sort) and
  the L1 parity programs could join the budget once a run of each on the
  counting host is fast enough for a proof; sort is not today.
- **Optional simplifications.** Consider sharing decimal digit loops or
  extracting a separate bigint linker when a concrete use warrants it.
  Keep [pack edge cases](../../../fjs/ir/todo/addressless-pack-edges.md)
  and [closed named types](../../../fjs/ir/todo/closed-named.md) separate
  from the removal of host dependencies.

## After the runtime milestone

Decided 2026-12-17 (the owner, on an inventory of `main` at `8d3f8a17`):
"no Rust" names three milestones, and none is a prerequisite of another's
recognition. NaNVM, the FAST-to-Rust backend and Rust reference
implementations stay products of their own, not dependencies.

1. **The runtime with no Rust**: reached (the exit tests above).
2. **The compiler with no Rust**: the stable compiler, lowered through the
   IR, runs on the JavaScript host and gives output byte-identical to the
   JavaScript compiler with the same backend and configuration
   ([compiler-wasm.md](./compiler-wasm.md)). Its path has no Rust today;
   it is blocked by lowering refusals, not by Rust. `fjsrs` is a semantic
   reference where it fits, not the acceptance criterion.
3. **Self-hosting**: the compiler in WASM compiles its own source; a
   byte-identical next generation (a fixpoint) is a separate, later check.

NaNVM-shaped code is left in JavaScript and FJS, none of it Rust. Removing
it is architectural cleanup, not a condition of milestone 1:

| Item | Where | Plan |
| --- | --- | --- |
| The JavaScript host of `fjs:l1-native` | `fjs/ir/native/host` | Done (#4718): no module a proof loads imported a row. The `Native` IR interface (`fjs/ir/native`), which lowering calls and linking redirects to IR bodies, and the FJS rows (`fjs/wasm/runtime/l1/native`) stay |
| `Counting` fields only NaNVM used: `native?`, `trap?`, `made?`, `fail` | `fjs/ir/l0/host/types.ts` | Done (#4718, #4719): `native?` and `trap?` removed; `made` only on the test host; `fail` stays (the IR heap's bracket records throws through it) |
| The L0 view's container builders (`nanvmArrays`, `nanvmObjects`, the records pass's `Containers` form) | `fjs/ir/from_fast/spread`, `fjs/ir/records` | Later, once the compiler work settles |
| Any's host nibbles 4-7 (`nanvmKinds`) | `fjs/ir/runtime/any` | Later, with the item above |
| The test host's L0 view | `fjs/ir/host/js/test` | Stays (C1 of host-contract.md), apart from the production contract |

## Open questions

1. **NaNVM as a second host.** Answered: the differential run ended with
   the step. #4533 deleted the NaNVM host, and Sasha closed it in the
   post-step-7 decisions (2026-12-12, [after-step-7.md](./after-step-7.md)).
2. **Bigint admission.** #4384 chooses never-cross for short exports.
   Should repeated uses of a long host bigint share one admission?
   Decide after measuring the cost and specifying who releases the copy.
