# A runtime with no Rust: what is left, and in what order

2026-12-07. Proposed: the order below is a recommendation for the owner to
pick from, not a decision. The inventory and the
[import budget](../../../fjs/ir/benchmark/proof.mjs) are facts of this tip
on `main` after #4315 (empty start-up) and #4355 (bigint conversions; the
budget table is unchanged by #4355, which shrinks the bigint residual under
Hard). Task: [`fjs/ir/todo/no-rust.md`](../../../fjs/ir/todo/no-rust.md).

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
- **Still Hard (product runtime):** Ref counts of every remaining NaNVM
  handle; `Units.make_string` / `Words.make_bigint` for values that still
  cross (long IR / container / Native-fallback paths — not short export
  results: `bigSum` is empty via never-cross); host `call` / function
  reads / `throw` / brackets; `memory` / `data_base` / trap text; Native
  number rows; bigint fallbacks and L0 `BigInt.length` on NaNVM bigints.
  Host objects at entry still use NaNVM containers (`readFields`).
- **Temporary forks (do not over-clean):** `withHeap`, the mixed short /
  IR / NaNVM string surfaces, and `linkCrossing`. They retire with step 7
  when the last NaNVM consumer goes, not as a string-path cleanup ahead of
  seal / checker work.
- **The import budget makes the distance measurable.** A host proof runs
  the benchmark programs on the counting host, records which functions of
  NaNVM each one calls, and refuses both a new call and a budget entry
  that is no longer called, so the budget only shrinks.
- **Recommended remaining order:** checker refinement (after seal /
  `addressless` A1–A5, landed), then host objects + bigint budget
  close + number rows (in parallel), then NaNVM retired (step 7). The
  Collatz milestone stays postponed by the owner's word (2026-12-04).

## The goal

A program emitted from the IR runs with no NaNVM: its loader instantiates
it on a memory, a table and a JavaScript host of a few functions (the
brackets of a call and a trap's text), and no `.wasm` built from Rust. The
import budget of every benchmark program is empty, and so is the budget
of the module's start-up.

NaNVM itself is not removed by this goal. It stays a VM of its own, and it
may stay a second host in tests, where a difference from it is a bug in
one of the two.

## Classes

| Class | Meaning |
| --- | --- |
| **Hard** | The runtime cannot correctly run today's default programs without this NaNVM (or NaNVM-shaped ABI) surface |
| **Temporary fork** | Dual path kept on purpose while both heaps / hosts coexist; retire with step 7 or when the last consumer vanishes. Do not over-invest in cleaning these ahead of seal / checker work |
| **Test / demo** | Dual-host proofs, NaNVM `.wasm` harness, budget measurement |
| **Doc / todo** | Trackers and design notes |

Measurable ground truth for "how much Rust is left" is
[`fjs/ir/benchmark/proof.mjs`](../../../fjs/ir/benchmark/proof.mjs) on this
tip — not a frozen prose table from an earlier pin.

## What a program still takes from Rust

Each row is a group of NaNVM's imports that a linked program may still
need, as [`fjs/ir/l0`](../../../fjs/ir/l0/module.f.js) and
[`fjs/ir/native`](../../../fjs/ir/native/module.f.js) declare them, with
its class and the work that removes it.

| Group | Imports / surface | Class | Why it remains | Removes it |
| --- | --- | --- | --- | --- |
| Host objects | `find`, `item` (and related container reads on a host value) | Hard | `readFields` still gets its object from the host as a NaNVM object | Host→IR copy at entry ([heap-containers.md](../../../fjs/ir/todo/heap-containers.md) follow-up) |
| Host call + arg array | `begin_array`, `push`, `seal`, `call`, `dup_ref`, `drop_ref` | Hard | `callMany`'s callee is the host's; IR args are copied into a NaNVM array for that call | Step 7 (host call without NaNVM objects) |
| Host / NaNVM function reads | `frame`, `text`, `length`, `make_function` (plus the adapter's `invoke`) | Hard | A NaNVM / host function still answers `frame` / `text` / `length` through L0; an IR function that crosses becomes NaNVM's `make_function` of its wrapped entry ([functions/module.f.js](../../../fjs/ir/runtime/functions/module.f.js)) | Step 7 ([functions-in-ir.md](../../../fjs/ir/todo/functions-in-ir.md); [functions.md](./functions.md)) |
| Throw + brackets | `throw`, host `has_thrown` / `thrown`, `enter` / `leave` / `recover` | Hard | Thrown value and recovery stay NaNVM's while any NaNVM handle lives | Step 7 ([functions.md, choice 5](./functions.md#5-the-thrown-value); [functions-in-ir.md](../../../fjs/ir/todo/functions-in-ir.md)) |
| Crossing makers | `Units.make_string`, `Words.make_bigint`; container makers used by `nanvm_made` / `nanvm_made_object` (`begin_array`, `push`, `begin_object`, `push_property`, `seal`); and the `nanvm_*` park / copy paths | Hard (also a temporary fork) | Required wherever an IR value still meets a NaNVM consumer (e.g. an IR object as a host-function argument → `nanvm_object`); hosts trap an IR box with `not a value` ([containers/module.f.js](../../../fjs/ir/runtime/containers/module.f.js)) | Step 7 deletes `linkCrossing` / park once no consumer remains ([crossing.md](./crossing.md); [deep-crossing.md](../../../fjs/ir/todo/deep-crossing.md)) |
| BigInt residual | `Words.make_bigint` (long IR / container / Native-fallback paths); L0 `BigInt.length`; Native `bigint*` fallbacks for host / non-decimal / oversize operands **and** zero-divisor divide / remainder | Hard | Short results stay IR-only on the `linkCrossing` export path (**never-cross**; `bigSum` empty); a short inside a NaNVM container or a Native fallback still pays `make_bigint`; a host / NaNVM bigint still goes through L0 `BigInt.length` in `bigint_short` / `bigint_length` ([bigint/module.f.js](../../../fjs/ir/runtime/bigint/module.f.js)); Native fallbacks remain after IR arith and after #4355's conversions, including IR÷0 / rem-0 which still call Native so NaNVM can throw | Drop remaining NaNVM-bigint paths ([bigint-in-ir.md](../../../fjs/ir/todo/bigint-in-ir.md); IR-owned zero-divisor throw; admit host bigints into IR at entry) |
| Number rows | `numberRemainder`, `numberShiftRight`, `numberAnd`, `numberToString`, `stringToNumber` | Hard | General cases still Rust; not in today's benchmark budgets (Collatz still cares about `numberToString`) | Step 5 ([number-rows-in-ir.md](../../../fjs/ir/todo/number-rows-in-ir.md)) |
| Ref | `dup_ref`, `drop_ref`, `same_ref`, `kind_ref` | Hard | Counts of every remaining NaNVM reference (kinds 4–8); IR refs (9–13) go to Heap | Step 7 |
| Memory / loader | `memory`, `data_base`, `reserve`, `trap_text_*` | Hard | NaNVM's `.wasm` (or a NaNVM-shaped counting host) still owns memory and misuse text; static UTF-16 needs 8-aligned `data_base` | Step 7 + [one-loader.md](../../../fjs/ir/l0/host/todo/one-loader.md) |
| Shared NaN-box layout | short string and NaNVM kind nibbles 4–8 shared with Rust `abi.rs`; IR kinds 9–13 and the short-bigint box (tag bit 0) are IR-only (Rust `unbox` has no short bigint) | Hard (layout) | Dual ownership of the shared scalar / short-string / dyn-ref layout until only an IR host remains | Step 7 (IR owns the ABI; Rust copy becomes test-host-only) |
| `withHeap` + mixed String | Any / String `withHeap`, form-2 NaNVM strings, the whole remaining L0 String surface (`length`, `unit`, `from_unit`, `concat`, `substring`; `make_string` is under Crossing), `linkString` after `linkAny` | Temporary fork | Dual heap / host until NaNVM strings go away; the IR heap String module exports only `length` / `unit` / `concat` / `substring` and falls through to L0 on form-2, while `from_unit` is never overridden and stays L0 for L1 paths such as string indexing ([string/heap.f.js](../../../fjs/ir/runtime/string/heap.f.js); [l0 String](../../../fjs/ir/l0/module.f.js)) | Step 7 wholesale; **do not** schedule early cleanup |
| `linkCrossing` | pipeline after `linkHeap` | Temporary fork | Wraps every owned / borrowed value that enters L0 / L1 | Step 7 |
| Opt-out flags | `containers: false`, `functions: false` | Temporary fork | All-NaNVM paths kept for proofs | Remove when unused |
| Dual-host proofs / budget | `benchmark/proof.mjs`, `nanvm.test.mjs`, crossing / containers / functions / bigint host proofs | Test / demo | Encode the dual-host contract (IR box must never reach NaNVM unboxed) | May remain as a differential second host after step 7 (open question) |
| Trackers | this note, [`fjs/ir/todo/no-rust.md`](../../../fjs/ir/todo/no-rust.md), step todos | Doc / todo | Roadmap and checklists | Updated as steps land |

Already off NaNVM for default programs (keep the todos; do not re-open as
blockers): IR containers for program-built arrays / objects (`longArray`
empty), IR function values (`callLocal` empty), static / short string
literals (start-up empty on this tip), IR bigint arith for IR operands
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

The budget on this tip:

| Program | Calls of NaNVM |
| --- | --- |
| (start-up) | none |
| `sumTo`, `sumToAny`, `fib`, `shortOps`, `repeat`, `callLocal`, `longArray` | none |
| `readFields` | `find`, `item` |
| `callMany` | `begin_array`, `call`, `dup_ref`, `drop_ref`, `push`, `seal` |
| `bigSum` | none |

It records names, not counts: a count changes with every lowering lever,
and the timings in benchmark.md already show the cost. It records what a
program calls, not what it imports: the emitter imports every function of
each interface today, whether a program reaches it or not, so a static
check waits for the emitter to import only what is reached (a candidate in
[Later](#later)).

## The order

Each step is a stack of PRs that keeps every proof green and shrinks the
budget where it can. Steps 1–4 and most of 6 are done; what remains is
ordered for signal over noise and matches the locked preferences (Heap
measure done → seal / `addressless` (done) → checker refinement → host
objects / bigint budget / number rows → step 7). Do not over-invest in
cleaning mixed string / `withHeap` / `linkCrossing` surfaces before that.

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
   in; `bigSum` empty via never-cross short export. Conversions merged in
   #4355; zero-divisor throw, host-bigint admission, and optional
   `linkBigInt` cleanup remain. Original step 5 (number rows) is still
   open and sits in the remaining table below.
6. **Seal / `addressless`** ([addressless.md](./addressless.md)) A1–A5.
   Closed the 16-bit code-unit trust hole (`CodeUnit` brand + String
   short-box and short-BigInt pack seals). Checker / IR spelling; not a
   Rust-call removal. Parked pack/mark edges:
   [addressless-pack-edges.md](../../../fjs/ir/todo/addressless-pack-edges.md).

### Remaining (preference order)

| Order | Work | Why this slot | Budget / NaNVM effect |
| --- | --- | --- | --- |
| **1** | **Checker refinement** ([comparison-refinement.md](./comparison-refinement.md)) | After seal / addressless (done); formal H2b follow-on; must not treat range ≤ 16 as address-free; brands opaque to the interval lattice | Docs + checker; not NaNVM |
| **2a** | **Host objects at entry** ([heap-containers.md](../../../fjs/ir/todo/heap-containers.md) follow-up) | Empties `readFields` | Drops `find` / `item` for host objects |
| **2b** | **BigInt budget close** ([bigint-in-ir.md](../../../fjs/ir/todo/bigint-in-ir.md)) | `bigSum` empty (never-cross short export); finish non-decimal / oversize fallbacks only as needed; admit host bigints so L0 `BigInt.length` goes too; IR-owned zero-divisor throw (today Native `slow` / `fallback`) | Drops remaining `make_bigint` / `BigInt.length` / residual `Native.bigint*` |
| **2c** | **Number rows** ([number-rows-in-ir.md](../../../fjs/ir/todo/number-rows-in-ir.md), original step 5) | Independent; Collatz / `numberToString`; absent from current budgets | Drops `fjs:l1-native` number rows |
| **2d** | Optional: `linkBigInt` cleanup + share digit loops with number rows | Do not over-invest; listed as later in bigint-in-ir | Structural, not budget-critical |
| **3** | **NaNVM retired from programs (step 7)** | Last Hard cluster: Ref, host `call` / `throw`, brackets, Units / Words / container makers for crossing leftovers (`begin_array` / `push` / `begin_object` / `push_property` / `seal`), memory / `data_base` / trap text; delete `linkCrossing` / `nanvm_*` park / string form-2 | Loader ([one-loader.md](../../../fjs/ir/l0/host/todo/one-loader.md)) + heap-held throw; NaNVM may remain test-only |
| **∞** | **Do not schedule** over-cleaning of mixed string / `withHeap` / `linkCrossing` | Preference explicit | Temporary fork until step 7 deletes the NaNVM string path wholesale |

Parallel hygiene (for example `hint({ inline: 'always' })`) stays parallel;
not a NaNVM dependency. Rope stays off the path (H3d numbers did not
indicate it).

### The Collatz milestone, postponed

The perf demo's Collatz program (#4241) is close to running with no Rust:
with #4242, a run calls only `numberToString` a few times and string work
that steps 4 and 5 remove. The owner postponed it on 2026-12-04, since it
touches none of the programs that are slow today.

## Later

- **Import only what is reached.** The emitter would import a function of
  an interface only where the program calls it, so the budget can be read
  from the module's import section as well as from a run.
- **Programs outside the benchmark.** The perf demos (Collatz and sort) and
  the L1 parity programs could join the budget once a run of each on the
  counting host is fast enough for a proof; sort is not today.
- **Dual NaN-box ownership.** JS [`box/module.f.js`](../../../fjs/ir/runtime/box/module.f.js)
  vs Rust `abi.rs` as a deliberate end-state task when NaNVM is only a
  second test host.
- **Explicit step-7 checklist** for retiring `linkCrossing` / `nanvm_*` /
  string form-2 and every remaining L0 String / Functions / BigInt /
  Containers import still reachable on a default link (behavior is implied
  today; no leaf todo list yet). Further per-import residual discoveries
  belong there once the Hard clusters above are named.

## Open questions

1. **NaNVM as a second host.** Should the proofs keep running on NaNVM's
   `.wasm` after step 7, as a differential check, or should that run end
   with the step?
2. **Short-bigint ABI on the host.** **Decided (never-cross):** short
   results stay IR-only on the `linkCrossing` export path; counting host
   already reads the box. Revisit only if dual-host differential proofs
   need short results on NaNVM `.wasm`
   ([bigint-in-ir.md](../../../fjs/ir/todo/bigint-in-ir.md)).
