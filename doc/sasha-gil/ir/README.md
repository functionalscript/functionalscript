# Code IR

Design notes for the code IR: a typed tree, written as an eDSL, one phase
before each target. These notes moved here from
[`../wasm`](../wasm/README.md) on 2026-11-11, because the IR is shared by
every backend, not only WASM: WASM first, then Rust, and later other
targets such as C++, Zig or LLVM IR
([modular runtime](../wasm/modular-runtime.md)).

These are working notes, not a spec. A decision is recorded in the
[WASM README's Decisions](../wasm/README.md#decisions) until this folder
has its own table.

## Notes

| Note | Holds |
| --- | --- |
| [direction.md](./direction.md) | Discussion with the owner, 2026-12-09: general-purpose typed IR, modular runtime and resource-policy independence; direction only, nothing scheduled |
| [definition.md](./definition.md) | Proposed, not decided: one definition shaped from the two notes below, with the FAST-to-WASM role first. Modules and interfaces, sixteen term forms, ownership as two capabilities, a core that needs no memory, the lowering from normalized FAST, and an order of work. A prototype takes three bodies of the L1 module to WASM |
| [TODO_DESIGN.md](./TODO_DESIGN.md) | The review of 2026-11-12: where the notes contradict each other, stale statements, design gaps, and words that mean two things |
| [ir-design.md](./ir-design.md) | The first, independent design: types, op tables, effects, control flow, the lifetime pass, emitters, and the unpacked `str` |
| [type-system.md](./type-system.md) | Proposed, not decided: the IR as both the code generator's IR and a safe typed language for writing the runtime by hand, with exact integer ranges, sums with declared bit layouts, derived ownership, and a low level under the high one; revised after a second review, the comparison and the NaN box check |
| [comparison.md](./comparison.md) | The comparison round: the plan set against Binaryen's IR, CLIF, MIR, MLIR, Lean's IR, Perceus and Habit's bitdata, and where each finding went |
| [pointer-width.md](./pointer-width.md) | Decided: how a heap reference fits the NaN box on Rust, where pointers may be wider than 48 bits. Rust's heap is one buffer read in safe code, and a reference is an offset into it, as on WASM |
| [nan-box-patterns.md](./nan-box-patterns.md) | The 23 bit patterns of the NaN box that type-system.md's layout proof checks, with what each holds, and the check that ran on them |
| [nan-box-in-ir.md](./nan-box-in-ir.md) | A check of type-system.md: the whole NaN box and nineteen functions over it, written in its eDSL and run by a prototype. Its two main points and thirteen smaller rules are now in type-system.md, still proposed |
| [runtime-in-ir.md](./runtime-in-ir.md) | Built: slice 1 of the runtime written in the IR, all four checkpoints merged (#4094–#4116). Any over Sergey's NaN box, linked into programs; NaNVM keeps references but speaks the box; the IR's bit operators; four checkpoints |
| [short-strings.md](./short-strings.md) | Design approved (#4118), built through S4 (#4121–#4127): short strings as a runtime-in-IR phase. String runtime-module interface, interchangeable implementations (host-backed, NaN memory-saving, NaN CPU-saving). After S4 the live string path is Heap-first (H3), not rope |
| [heap.md](./heap.md) | Proposed, with the owner's choices in it: a Heap module written in the IR, one interface and a module for each variant. The bump arena first, which in release neither counts nor frees and in debug counts in a header and traps on misuse; then paged size classes as the production heap, and a line heap as an experiment. Memory enters the IR as an interface whose calls the emitter writes as instructions, and a caught throw is recovered by a recount from the roots. The alternatives weighed, mimalloc compiled to WASM and WasmGC among them |
| [long-strings.md](./long-strings.md) | Decided (2026-11-27, option A on each of six choices): the Heap's first client. The long strings that the IR's own `concat` and `substring` make live in the IR heap, behind a kind nibble of their own, and NaNVM holds no reference into it: a long IR string is copied into a NaNVM string wherever it crosses, so the root table waits for H4. H3a–H3e done through measure (heap wins; rope not indicated); 8-bit units remain an experiment |
| [h4.md](./h4.md) | Decided (2026-11-28, option A on each of six choices): H4 design — paged size classes, region walk record, root table, recount `recover`, debug/test box tag; coding stack H4a–H4d |
| [comparison-refinement.md](./comparison-refinement.md) | Written (2026-11-28): formal rules for shipped H2b comparison-narrowing — interval lattice, sound transfer for `lt`/`le`/`eq` and negations, conservative joins and loops — checkable by the checker; docs/spec alongside H3, not a redesign. Coding follow-on is next after seal / `addressless` (A1–A5 landed) |
| [addressless.md](./addressless.md) | Landed (A1–A5, 2026-12-07): closed the 16-bit `addressless` trust hole — brand `CodeUnit`, String short-box + short-BigInt pack address-free `seal`; parked pack/mark edges in `fjs/ir/todo/addressless-pack-edges.md`; not a NaNVM-call removal |
| [defined-hooks.md](./defined-hooks.md) | Decided (choice C): how a module counts a type that it defines. Its `dup` and `drop` are functions over the carrier's bits, the lifetime pass wraps them with `unseal`, `release` and `seal`, and Any's hooks call NaNVM only for a reference |
| [no-rust.md](./no-rust.md) | Proposed (2026-12-04; inventory refreshed 2026-12-07): what still keeps a program on NaNVM's Rust `.wasm`, classified Hard / temporary fork / test / doc, the live import budget, and the remaining order (checker → host objects / bigint / number rows → step 7; seal / addressless done) |
| [no-rust-programming.md](./no-rust-programming.md) | Implementation planning companion to no-rust.md: baseline, loader, boundary inventory, host calls, recovery and exit proofs; proposed contracts require owner review |
| [after-step-7.md](./after-step-7.md) | Decided (2026-12-12, Sasha answered its ten decisions): living coordination plan for the AI assistants working after no-Rust step 7: a dated state snapshot, what step 7 holds, work streams S1-S8 with order and owners, conventions and traps |
| [bigint.md](./bigint.md) | Proposed (2026-12-05, the recommended option of each of seven choices, while the owner was away): step 6 of no-rust.md, bigints in the box and the IR heap (sign and 51-bit magnitude, canonical short form, nibble-10 blocks of 32-bit limbs, NaNVM's size limit, rows redirected from `Native`) and the order of PRs |
| [containers.md](./containers.md) | Decided (2026-12-05, option A on each of eight choices): step 2 of no-rust.md, containers in the IR heap: (paged heap after H4e, recount with edges, builders by destination, the array crossing, slot ownership, growth, block layout, one opt-in flag) and the order of PRs |
| [functions.md](./functions.md) | Proposed (2026-12-06, a recommended option on each of six choices): step 3 of no-rust.md, function values and throws in the IR heap (the block, the code's ABI, the crossing, the benchmark, the thrown value) and the order of PRs |
| [callable-representation.md](./callable-representation.md) | Proposed (2026-12-15): whether every function gets one callable form independent of inlining; today's call policy, witnesses from the stable compiler (groups, recursion depth, exports as values), options A/B/C and two questions |
| [host-contract.md](./host-contract.md) | Decided (2026-12-14, S3 of after-step-7.md, C1-C7 picked by Sasha): the JavaScript host's contract with a linked program: three classes of boxes, the 10 imports, the exports a host may call, rules R1-R8 (identity, ownership transfer, borrowing, duplication, release, callback lifetime, throws and recovery, trap text), what the counting host has beyond it, decisions C1-C7 and the follow-up PRs. Found: `keep()` absorbs pins (no failure) |
| [host-boundary-inventory.md](./host-boundary-inventory.md) | Investigation (2026-12-10, no-Rust step 7a, nothing decided): every host boundary left at main `16451e0` (producer, representation, ABI, ownership, release on normal and failure paths), host-call contract alternatives (recommends a borrowed IR array read through exported functions), callbacks, throws and recovery invariants, retirement prerequisites, missing proofs, and ten owner decisions. Found: IR values the host holds are not roots |
| [benchmark.md](./benchmark.md) | A measurement of untyped programs lowered to WASM on NaNVM's `.wasm`, beside JavaScript and the counting host: after slice 12, after the first three levers, after linkAny / short strings, and after H3d (linked IR heap: `shortOps` ~4×, `repeat` ~1.6×, `longArray` ~1.2×). Where the time goes, and the levers left |

A note's companion files are named after it: `definition.check.mjs` and
the other `definition.*.mjs` files belong to
[definition.md](./definition.md), `nan-box-in-ir.check.mjs` and the other
`nan-box-in-ir.*` files to [nan-box-in-ir.md](./nan-box-in-ir.md),
`nan-box-patterns.check.py` to
[nan-box-patterns.md](./nan-box-patterns.md), and the `benchmark.*.mjs`
files to [benchmark.md](./benchmark.md), whose untyped programs live in
[`fjs/ir/benchmark`](../../../fjs/ir/benchmark/programs.f.js). They are prototypes,
not part of the build. Each `.mjs` among them starts with
`// @ts-nocheck`, because the repository's tsconfig type-checks every
`.mjs` and these are plain JavaScript without types.

## What the IR builds on

The runtime boundary stays in [`../wasm`](../wasm/README.md). The IR names
it through its tables:

- the `l0` table is the [L0 design](../wasm/l0-design.md), and with a
  [modular L0](../wasm/modular-l0.md#the-code-ir), its rows are grouped by
  module;
- the `l1` table is the [L1 design](../wasm/l1-design.md);
- the `str` table is the String module of the
  [modular runtime](../wasm/modular-runtime.md), inlined as
  [fragments](../wasm/inline-fragments.md#runtime-modules).

[definition.md](./definition.md#modules-and-interfaces) proposes to name
it through interfaces instead: one for each of L0's five modules and one
for L1's native rows.

## Next

**Heap-first (2026-11-28).** H3 through measure is done: H3a→H3e in
[long-strings.md](./long-strings.md) and
[`fjs/ir/todo/heap.md`](../../../fjs/ir/todo/heap.md); H3d's emit-B rows
show the heap wins (`shortOps` ~4×, `repeat` ~1.6×, `longArray` ~1.2×),
with no keep-off card
([benchmark.md, After H3d](./benchmark.md#after-h3d-linked-ir-heap)).
Rope (if any) is optional and only if a later wall asks — do not start a
parallel rope design from these rows. `withHeap` and the mixed short /
IR-heap / NaNVM String surfaces are a temporary fork until NaNVM strings
go away; do not over-clean them early. Design-first work may stay
stack-open: coding PRs may open while a design PR is still under review,
as long as they are git-based under that design branch.

Slice 1 of the runtime-in-IR work and short strings S1–S4 are built
([runtime-in-ir.md](./runtime-in-ir.md), [short-strings.md](./short-strings.md)).
The Heap's bump arenas, H3a–H3e (Any `withHeap`, long IR strings, the
crossing, the heap linked by default and its measure) and H4a (arena
roots, `park`, and the host brackets, #4200, 2026-12-02) are on `main`.
H4's design note is [h4.md](./h4.md) (choices taken 2026-11-28; next
coding step H4b).

Still waiting for the owner:

1. **The review of [definition.md](./definition.md).** Its
   [open questions](./definition.md#open-questions) each carry a
   recommendation; `fjs/ir` already follows most of them.
2. **The edits that follow from it**, which
   [definition.md](./definition.md#what-changes-in-the-other-notes) and
   [TODO_DESIGN.md](./TODO_DESIGN.md) list.
