# Code IR

Design notes for the code IR: a typed tree, written as an eDSL, one phase
before each target. These notes moved here from
[`../wasm`](../wasm/README.md) on 2026-11-11, because the IR is shared by
every backend, not only WASM. WASM was the first backend and C is the
second ([c-backend.md](./c-backend.md)); the
[modular runtime](../wasm/modular-runtime.md) note names Rust, C++, Zig and
LLVM IR as later targets.

These are working notes, not a spec. A decision is recorded in the
[WASM README's Decisions](../wasm/README.md#decisions) until this folder
has its own table.

## Reading order (2026-12-28)

For implemented behavior start with the [IR guide](../../../fjs/ir/guide/README.md)
and [implementation README](../../../fjs/ir/README.md). For approved direction
see [direction.md](./direction.md). For unfinished work see the
[IR TODOs](../../../fjs/ir/todo/). For the current focus see
[Current priorities](#current-priorities-2026-12-28). The
[coordination plan](./after-step-7.md) records the historical work streams after no-Rust
step 7; its priorities are dated 2026-12-18 and are not the current queue.
The dated design notes and benchmarks below describe their own revisions;
old NaNVM paths and proposed type forms are not current contracts.

## Notes

| Note | Holds |
| --- | --- |
| [direction.md](./direction.md) | Discussion with the owner, 2026-12-09: general-purpose typed IR, modular runtime and resource-policy independence; updated 2026-12-14 with approved B/C direction and private composition bridge; production design still open |
| [aspects.md](./aspects.md) | Decided 2026-12-24, not built: six aspects of `fjs/ir` (language, disciplines, passes and emitters, representation, build policy, source language), the rule of what imports what, the six imports and seven places that break it, five boundaries (G1–G5, all A), what was verified (the ownership marks exclude each other; a boundary proof from the parser's imports is feasible) and ten steps |
| [declared-shapes.md](./declared-shapes.md) | Decided 2026-12-23, partly built: a sealed type declares its bit patterns as data, the checker proves an address-free seal by known bits and imports no runtime, components claim patterns that composition checks, and String gives other components one contract. Six decisions and eight steps; steps 3–4 remain gated |
| [declared-shapes-gates.md](./declared-shapes-gates.md) | Evidence and outstanding obligations for steps 3–4, at `2a49bd1e`; a source audit and isolated checks, not permission to remove the old rule or the brands |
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
| [facts.md](./facts.md) | Proposed (2026-12-31): stage 3 of the plan for types and contracts. A named fact in an IR type names a predicate of the module; `holds` is proven or tested, `promised` carries its ground and says nothing as a set; the checker decides each call; a function's promises, each with a reason, are the module's list of trust. Local prototype, checked on a model of sorted_list |
| [addressless.md](./addressless.md) | Landed (A1–A5, 2026-12-07): closed the 16-bit `addressless` trust hole — brand `CodeUnit`, String short-box + short-BigInt pack address-free `seal`; parked pack/mark edges in `fjs/ir/todo/addressless-pack-edges.md`; not a NaNVM-call removal |
| [defined-hooks.md](./defined-hooks.md) | Decided (choice C): how a module counts a type that it defines. Its `dup` and `drop` are functions over the carrier's bits, the lifetime pass wraps them with `unseal`, `release` and `seal`, and Any's hooks call NaNVM only for a reference |
| [no-rust.md](./no-rust.md) | Reached (2026-12-17): the runtime milestone, a program runs with no Rust module (exit tests of 2026-12-13 and, after S3, 2026-12-17); the dependency table and import budget, and what follows as three milestones (runtime, compiler, self-hosting) plus the NaNVM-shaped cleanup list |
| [no-rust-programming.md](./no-rust-programming.md) | Implementation planning companion to no-rust.md: baseline, loader, boundary inventory, host calls, recovery and exit proofs; proposed contracts require owner review |
| [after-step-7.md](./after-step-7.md) | Decided (2026-12-12, Sasha answered its ten decisions): historical coordination plan for the AI assistants working after no-Rust step 7: a dated state snapshot, what step 7 holds, work streams S1-S8 with order and owners, conventions and traps |
| [bigint.md](./bigint.md) | Proposed (2026-12-05, the recommended option of each of seven choices, while the owner was away): step 6 of no-rust.md, bigints in the box and the IR heap (sign and 51-bit magnitude, canonical short form, nibble-10 blocks of 32-bit limbs, NaNVM's size limit, rows redirected from `Native`) and the order of PRs |
| [containers.md](./containers.md) | Decided (2026-12-05, option A on each of eight choices): step 2 of no-rust.md, containers in the IR heap: (paged heap after H4e, recount with edges, builders by destination, the array crossing, slot ownership, growth, block layout, one opt-in flag) and the order of PRs |
| [functions.md](./functions.md) | Proposed (2026-12-06, a recommended option on each of six choices): step 3 of no-rust.md, function values and throws in the IR heap (the block, the code's ABI, the crossing, the benchmark, the thrown value) and the order of PRs |
| [callable-representation.md](./callable-representation.md) | Proposed (2026-12-15): whether every function gets one callable form independent of inlining; today's call policy, witnesses from the stable compiler (groups, recursion depth, exports as values), options A/B/C and two questions |
| [host-contract.md](./host-contract.md) | Decided (2026-12-14, S3 of after-step-7.md, C1-C7 picked by Sasha): the JavaScript host's contract with a linked program: three classes of boxes, the 10 imports, the exports a host may call, rules R1-R8 at that revision (identity, ownership transfer, borrowing, duplication, release, callback lifetime, throws and recovery, trap text), what the counting host has beyond it, decisions C1-C7 and the follow-up PRs. Found: `keep()` absorbs pins (no failure) |
| [host-boundary-inventory.md](./host-boundary-inventory.md) | Investigation (2026-12-10, no-Rust step 7a, nothing decided): every host boundary left at main `16451e0` (producer, representation, ABI, ownership, release on normal and failure paths), host-call contract alternatives (recommends a borrowed IR array read through exported functions), callbacks, throws and recovery invariants, retirement prerequisites, missing proofs, and ten owner decisions. Found: IR values the host holds are not roots |
| [formal-verification.md](./formal-verification.md) | Investigation (2026-12-17, nothing decided): formal semantics of WASM that exist (WasmCert, WasmRef, Iris-Wasm, SpecTec), verified compilers (CompCert, CakeML, CertiCoq-Wasm), JS semantics (λJS, JSCert, KJS), translation validation; why a correctness proof would not stop refusals (completeness, not soundness); effort estimates and a staged plan; decisions F1-F3; verifying annotated FJS programs (lessons from F*, Liquid Haskell, Stainless, Dafny; Bend 2 laws/proofs workflow; options P-A..P-F; decisions P1-P4); F* as a tool, X1-X4 (F4) |
| [benchmark.md](./benchmark.md) | A measurement of untyped programs lowered to WASM on NaNVM's `.wasm`, beside JavaScript and the counting host: after slice 12, after the first three levers, after linkAny / short strings, and after H3d (linked IR heap: `shortOps` ~4×, `repeat` ~1.6×, `longArray` ~1.2×). Where the time goes, and the levers left |
| [second-backend.md](./second-backend.md) | Investigation (2026-12-20, nothing decided): which second backend after WASM: C (recommended), Rust from the low level, LLVM IR, Zig, Go, Cranelift/QBE, or compiling our `.wasm` with wasm2c; what the low level needs a target to spell, a wasm2c + clang measurement (native about 2.5× over V8; plain JS still faster on 6 of 9, so the runtime dominates), questions Q1-Q5 for Sergey |
| [refusals.md](./refusals.md) | Inventory (2026-12-21, no code changed): the valid FJS that the FAST → IR → WASM path refuses, from about 500 compiled and Node-compared programs; 14 kinds (R1–R14; R1–R4, R7–R9 and R11–R14 are fixed) and 2 of the entry (E1, E2, both fixed), as of 2026-12-25, classed as not built, run time, limit, guard or defect; where each of the 92 refusal sites of `from_fast` stands on the compiler's route; recommended fix order |
| [c-backend.md](./c-backend.md) | Design (2026-12-21; choices C2 to C8 and C10 decided): the implemented IR to C backend in [`fjs/ir/c`](../../../fjs/ir/c/module.f.js), with compiler-through-C self-build CI landed in #5073. Where the emitter plugs in, each construct in C, memory as one buffer with guard pages, traps by setjmp/longjmp, the function table, static state, the host in C (contract, admission and readers, effect runner), file split and toolchain, tests (JS = WASM = C), choices C1-C10 and slices c1-c7 to self-compile via C |
| [for-of-arrays.md](./for-of-arrays.md) | Decided (2026-12-21: F1 A, then F2 A; F3 postponed): why `for…of` over an array costs about 400 ns per item in the IR (L1 `tryFold`: two calls through function values, four arrays, reads by string key), the measurement (an index loop is 15× faster; the source writer's recovery run before lowering takes `forOf` from 192 to 12 ms), choices F1-F4 and the order of PRs |
| [utf8-loop.md](./utf8-loop.md) | Decided (2026-12-25, #4998 closed without a merge): a UTF-8 loop with no array per code unit gives the compiler built as C 0.6% of instructions and makes the loop 5 to 12% slower in Node; why, and where the cost should go instead (the lowering of an `if` that sets several variables, an ASCII path) |
| [pass-pipeline.md](./pass-pipeline.md) | Decided (2026-12-23: P1–P5 all A), implemented in #5033, #5042, #5047, #5050 and #5058: one module that holds the chain of passes between the lowering and an emitter (`lifetime`, `check`, `assume`, the hooks), as data that every caller and the driver read, and one preparation step (`Ready`: literals, data segment, table of codes) that the C and the WASM emitters share. Why: eleven callers write the chain by hand, and a merge lost `assume`. Five choices (P1–P5), what was picked, and an order of pull requests. |
| [type-guarantees.md](./type-guarantees.md) | Proposed (2026-12-31), stage 1 of the plan for types and contracts: what it means that a value has a type, the four grounds of a statement (proven, tested, sampled, trusted), what may rest on each, what `refine` proves, and four findings for the next stages |
| [type-guarantees-compared.md](./type-guarantees-compared.md) | Comparison (2026-12-31, decides nothing): the four grounds beside Dafny (`assume`, `expect`, `assert`, `dafny audit`), SPARK (assurance levels, proof with test, managed assumptions), Lean (tracked axioms), F\*, Liquid Haskell, and hybrid and gradual checking; what to take, what to avoid, and what it says about the open questions. Says which sources were read and which were not |
| [trusted.md](./trusted.md) | Inventory (2026-12-31): every point taken on trust, as the base that stays (B1-B8), what `main` trusts and need not (M1), and what only the local prototypes trust (P1-P9), each with its evidence and the way it goes. A new point of trust adds a row here |
| [two-entries.md](./two-entries.md) | Agreed (2026-12-30), not built: the compiler makes two entries of one exported function, a typed one for calls whose types and contract are proven and one of `any` for JavaScript, which checks types and cheap conditions in a normal build and everything in a checking build. What works today, the gaps of the IR, five open questions |
| [refined-types.md](./refined-types.md) | Agreed (2026-12-31), built only as a local prototype, not on `main`: a sealed type gets one typed part that says what its variants hold (items, places, one text), with alternatives kept apart only by what one level of testing tells apart; the interface declares relations on signatures so the checker knows no function by name; a checked `refine` replaces the trusted `as`; named types from the start. Four choices, the order, and how the prototype narrows a type by a test |

## Research and experiment notes

These notes are dated investigations, proposals and experiment reports. Each
says in its opening what is decided; none of them is a current contract
unless a note in the table above says so.

| Notes | Hold |
| --- | --- |
| [compiler-wasm.md](./compiler-wasm.md) | The FJS compiler of `fjs/stable.f.js` taken through the IR and WASM: the CLI adapter, the lowering refusals in the order they were met, and the runs. Its driver is [compiler-wasm.mjs](./compiler-wasm.mjs) |
| [crossing.md](./crossing.md) | H3c, the crossing between IR strings and NaNVM, and the heap steps after it (H3d, H3e, H4), with the pull request of each. A record: the NaNVM host is retired |
| [heap-reuse.md](./heap-reuse.md) | Reusing heap blocks for new values (2026-12-22): a count and a proposal. The owner chose to stop there and reduce allocations instead |
| [host-held-roots.md](./host-held-roots.md) | Host-held roots (2026-12-10, steps H0 to H2): what failed, the ownership model, and the contract the owner approved on 2026-12-11 |
| [runtime-contracts.md](./runtime-contracts.md) | Runtime semantic contracts (2026-12-10): representation, storage, ownership and recovery obligations. The owner approved R1 to R5; the other decisions are open |
| [runtime-dot-reuse.md](./runtime-dot-reuse.md) | Evidence on whether the common member dispatcher `runtime.dot` can replace member dispatch on the IR path; its witnesses are in [`runtime-dot-reuse`](./runtime-dot-reuse/at.f.js) and run by [runtime-dot-reuse.run.mjs](./runtime-dot-reuse.run.mjs) |
| [nanbox-inventory.md](./nanbox-inventory.md), [nanbox-formal.md](./nanbox-formal.md), [nanbox-classifier.md](./nanbox-classifier.md) | N1 to N3: an inventory of the NaN box of the runtime at a pinned commit, physical envelopes and provider-relative validity, and classifier agreement. No ABI is approved by them |
| [representation-algebra.md](./representation-algebra.md), [encoded-sums.md](./encoded-sums.md), [representation-abstraction.md](./representation-abstraction.md), [representation-resources.md](./representation-resources.md), [representation-storage.md](./representation-storage.md), [representation-review.md](./representation-review.md) | The representation algebra, proposals F1 to F8 (physical products, encoded sums, abstraction and composition, resource composition, typed storage) and their critical review. No contract is approved |
| [representation-v1.md](./representation-v1.md), [representation-v2.md](./representation-v2.md), [representation-v3.md](./representation-v3.md), [representation-v3-decision.md](./representation-v3-decision.md) | Experiments V1 to V3: pure packed construction, pure encoded sums, independent packet providers, and the composition obligations that follow. Prototypes: [`packed-v1`](../../../fjs/ir/packed-v1/module.f.js), [`encoded-v2`](../../../fjs/ir/encoded-v2/module.f.js), [`providers-v3`](../../../fjs/ir/providers-v3/module.f.js), and the `representation-v2.mjs` and `representation-v3.mjs` companions |
| [composition-private-bridge-experiment.md](./composition-private-bridge-experiment.md), [composition-private-bridge-results.md](./composition-private-bridge-results.md), [composition-ownership-results.md](./composition-ownership-results.md), [composition-authority.md](./composition-authority.md) | The B1 composition-private bridge: the experiment's specification, its results, ownership across the boundary (O1, O2), and a research note on composition authority. Experimental code in [`bridge-b1`](../../../fjs/ir/bridge-b1/module.f.js) and [`ownership-b1`](../../../fjs/ir/ownership-b1/module.f.js) |
| [resource-contract-witness.md](./resource-contract-witness.md), [resource-r2.md](./resource-r2.md), [resource-r3.md](./resource-r3.md), [resource-r4.md](./resource-r4.md), [resource-r5.md](./resource-r5.md), [resource-r6.md](./resource-r6.md), [resource-r7.md](./resource-r7.md), [resource-r8.md](./resource-r8.md) | Direction C research on resource contracts, each with an executable witness: runtime-selected ownership (R2), optional linear handles and abnormal exits (R3), cleanup when a call fails (R4), an offer across two providers (R5), typed contracts and instance binding (R6), initialization across module boundaries (R7), memory across independently emitted modules (R8) |
| [arena.md](./arena.md) | Experiment report (2026-12-28), postponed by the owner until the lowering runs as small tasks: an arena for some functions in place of reference counts. The counting, the prototype on printed C (−18% CPU on one process, −11% wall on four), versions and restart, the real Heap and linking kept as local commits, the measurement on a free machine (about 6% on one process, nothing shown on four), why it waits and where to start again |

A note's companion files are named after it: `definition.check.mjs` and
the other `definition.*.mjs` files belong to
[definition.md](./definition.md), `nan-box-in-ir.check.mjs` and the other
`nan-box-in-ir.*` files to [nan-box-in-ir.md](./nan-box-in-ir.md),
`nan-box-patterns.check.py` to
[nan-box-patterns.md](./nan-box-patterns.md), and the `benchmark.*.mjs`
files to [benchmark.md](./benchmark.md), whose untyped programs live in
[`fjs/ir/benchmark`](../../../fjs/ir/benchmark/programs.f.js), and the
`refusals.*.mjs` files to [refusals.md](./refusals.md). They are prototypes,
not part of the build. Each `.mjs` among them but the `refusals.*.mjs`
files starts with `// @ts-nocheck`, because the repository's tsconfig
type-checks every `.mjs` and these are plain JavaScript without types;
the `refusals.*.mjs` files are typed and pass it.

## Current priorities (2026-12-28)

Status checked against `main` at `0a1160cb` on 2026-12-28; the narrow
strings of step 8 at `0c594236` on 2026-12-31. Maintain
open PRs and their review/CI gates before extending the implementation.

- The C backend and the shared [pass pipeline](./pass-pipeline.md) are
  built; [#5073](https://github.com/functionalscript/functionalscript/pull/5073)
  landed the compiler-through-C self-build CI check, and
  [#5089](https://github.com/functionalscript/functionalscript/pull/5089)
  landed the corresponding compiler-through-WASM byte-comparison job.
- [Declared shapes](./declared-shapes.md): steps 1–2 are merged, step 5
  is partial, steps 6–7 are merged. The known-bits rule still supplements
  the old pack rule. Steps 3 (switch the checker) and 4 (remove brands)
  remain gated; see [their evidence and obligations](./declared-shapes-gates.md).
- Step 8 is merged: the narrow record and the root that chooses it
  ([#5060](https://github.com/functionalscript/functionalscript/pull/5060),
  [#5065](https://github.com/functionalscript/functionalscript/pull/5065)),
  the hosts' direct reading
  ([#5084](https://github.com/functionalscript/functionalscript/pull/5084)),
  the faster narrow form
  ([#5113](https://github.com/functionalscript/functionalscript/pull/5113))
  and the narrow strings as the default of `build`
  ([#5128](https://github.com/functionalscript/functionalscript/pull/5128));
  `--strings stock` keeps the stock ones. See [step 8](./declared-shapes.md#steps).
- The runtime-without-Rust milestone is reached; the FJS compiler built
  through WASM already ran the compiler with byte-identical output to
  Node in the 2026-12-19 milestone. Retiring the old Rust L0 host does not
  retire the independent NaNVM VM or the Rust backend.

The architectural direction is unchanged ([direction.md](./direction.md)):
generic checking independent of FJS-specific encodings with checked static
composition of opaque providers first, and general resource ownership and
typed storage as longer-term goals. Historical H3/H4 plans, the NaNVM-hosted
benchmarks and the original definition review remain evidence, not a
current implementation schedule.
