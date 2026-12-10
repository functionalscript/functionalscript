# A runtime with no Rust: what is left, and in what order

2026-12-07. The inventory and budget below describe the declarations on
[main at fc311d9d1e](https://github.com/functionalscript/functionalscript/tree/fc311d9d1e).
The [remaining work](#remaining-preference-order) distinguishes expected
changes from verified results. Track progress in
[the runtime issue](../../../fjs/ir/todo/no-rust.md).

## December 9 checkpoint

The combined source revision [0d4aecea3515](https://github.com/functionalscript/functionalscript/tree/0d4aecea3515f6e73332606a6059b004802879f9) includes #4383, #4384, #4385, #4386, #4395, #4396, #4405, #4406, #4407, #4413 and #4416. Number formatting and parsing are implemented on the default IR path; their host proofs reject Native conversion calls. The declared benchmark budget still lists only `callMany` with six NaNVM call names, excluding admission and result conversion. This is a source audit, not a fresh execution of the combined proofs. Keep the measured baseline below until the combined proof runs are recorded.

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
  number rows; bigint fallbacks and L0 `BigInt.length` on host / NaNVM bigints
  (admit's word count and host `bigint_length`).
  Host objects at entry still use NaNVM containers (`readFields`).
- **Temporary forks (do not over-clean):** `withHeap`, the mixed short /
  IR / NaNVM string surfaces, and `linkCrossing`. They retire with step 7
  when the last NaNVM consumer goes, not as a string-path cleanup ahead of
  seal / checker work.
- **The import budget makes the distance measurable.** A host proof runs
  the benchmark programs on the counting host, records which functions of
  NaNVM each one calls, and refuses both a new call and a budget entry
  that is no longer called, so the budget only shrinks.
- **Next.** Verify the combined object, bigint and number changes. Verify the completed
  numerical conversions and share the loader independently. The remaining
  host calls, throws and ownership obligations determine when step 7 can
  remove the dual runtime.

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
its class and the work that removes it.

| Group | Imports / surface | Class | Why it remains | Removes it |
| --- | --- | --- | --- | --- |
| Host objects | `find`, `item` (and related container reads on a host value) | Hard → done for `readFields` | Host plain objects are admitted with `any.ir_object` at entry | Host→IR copy at entry ([heap-containers.md](../../../fjs/ir/todo/heap-containers.md) follow-up); host arrays still NaNVM |
| Host call + arg array | `begin_array`, `push`, `seal`, `call`, `dup_ref`, `drop_ref` | Hard | `callMany`'s callee is the host's; IR args are copied into a NaNVM array for that call | Step 7 (host call without NaNVM objects) |
| Host / NaNVM function reads | `frame`, `text`, `length`, `make_function` (plus the adapter's `invoke`) | Hard | A NaNVM / host function still answers `frame` / `text` / `length` through L0; an IR function that crosses becomes NaNVM's `make_function` of its wrapped entry ([functions/module.f.js](../../../fjs/ir/runtime/functions/module.f.js)) | Step 7 ([functions-in-ir.md](../../../fjs/ir/todo/functions-in-ir.md); [functions.md](./functions.md)) |
| Throw + brackets | `throw`, host `has_thrown` / `thrown`, `enter` / `leave` / `recover` | Hard | Thrown value and recovery stay NaNVM's while any NaNVM handle lives | Step 7 ([functions.md, choice 5](./functions.md#5-the-thrown-value); [functions-in-ir.md](../../../fjs/ir/todo/functions-in-ir.md)) |
| Crossing makers | `Units.make_string`, `Words.make_bigint`; container makers used by `nanvm_made` / `nanvm_made_object` (`begin_array`, `push`, `begin_object`, `push_property`, `seal`); and the `nanvm_*` park / copy paths | Hard (also a temporary fork) | Required wherever an IR value still meets a NaNVM consumer (e.g. an IR object as a host-function argument → `nanvm_object`); hosts trap an IR box with `not a value` ([containers/module.f.js](../../../fjs/ir/runtime/containers/module.f.js)) | Step 7 deletes `linkCrossing` / park once no consumer remains ([crossing.md](./crossing.md); [deep-crossing.md](../../../fjs/ir/todo/deep-crossing.md)) |
| BigInt residual | `Words.make_bigint` (long IR / container / Native-fallback paths); L0 `BigInt.length` (admit word-count + host `bigint_length`); Native `bigint*` for non-decimal / oversize operands | Hard | Short results stay IR-only on the `linkCrossing` export path (**never-cross**; `bigSum` empty); a short inside a NaNVM container or a Native fallback still pays `make_bigint`; IR÷0 / rem-0 throw in the IR through `Functions.throw`, with no Native call; host / NaNVM operands are admitted on each use via `Words.sign` / `read_words` / `scratch` (B2c), but host `bigint_length` and admit still call L0 `BigInt.length` ([bigint/module.f.js](../../../fjs/ir/runtime/bigint/module.f.js)); Native remains for oversize / mixed `bigintLess` | Admit once at entry and drop the `BigInt.length` residual ([bigint-in-ir.md](../../../fjs/ir/todo/bigint-in-ir.md)) |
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

The budget declared at the baseline revision:

| Program | Calls of NaNVM |
| --- | --- |
| (start-up) | none |
| `sumTo`, `sumToAny`, `fib`, `shortOps`, `repeat`, `callLocal`, `longArray` | none |
| `readFields` | none (host object admitted at entry) |
| `callMany` | `begin_array`, `call`, `dup_ref`, `drop_ref`, `push`, `seal` |
| `bigSum` | none |

It records names, not counts: a count changes with every lowering lever,
and the timings in benchmark.md already show the cost. It records what a
program calls, not what it imports: the emitter imports every function of
each interface today, whether a program reaches it or not, so a static
check waits for the emitter to import only what is reached (a candidate in
[Later](#later)).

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

#### What changes when the pending work lands

The baseline above is pinned to `fc311d9d1e`. These projections assume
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
   (2026-12-10); D1 and D2 are decided, D3–D10 are open.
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

**Exit test.** Load and run the default programs with no Rust module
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

- **Import only what is reached.** The emitter would import a function of
  an interface only where the program calls it, so the budget can be read
  from the module's import section as well as from a run.
- **Programs outside the benchmark.** The perf demos (Collatz and sort) and
  the L1 parity programs could join the budget once a run of each on the
  counting host is fast enough for a proof; sort is not today.
- **Optional simplifications.** Consider sharing decimal digit loops or
  extracting a separate bigint linker when a concrete use warrants it.
  Keep [pack edge cases](../../../fjs/ir/todo/addressless-pack-edges.md)
  and [closed named types](../../../fjs/ir/todo/closed-named.md) separate
  from the removal of host dependencies.

## Open questions

1. **NaNVM as a second host.** Should the proofs keep running on NaNVM's
   `.wasm` after step 7, as a differential check, or should that run end
   with the step?
2. **Bigint admission.** #4384 chooses never-cross for short exports.
   Should repeated uses of a long host bigint share one admission?
   Decide after measuring the cost and specifying who releases the copy.
