## Compile the common FJS runtime through Code IR

**Priority:** P2
**Status:** wip — investigation and planning; no production migration yet

### Problem

The common [runtime](../js/runtime/README.md) and
[member bodies](../js/members/module.f.js) were introduced to avoid
reimplementing language behavior in every executor
([#2869](https://github.com/functionalscript/functionalscript/pull/2869),
[#3013](https://github.com/functionalscript/functionalscript/pull/3013)).
The [original L2 design](../../doc/sasha-gil/wasm/l2-design.md) intended
the WASM backend to compile that same source. In reaching the compiler
through WASM, L1 acquired overlapping implementations, including map,
reduce, concat and statics. The growing single L1 source also approaches
the website's per-file size limit. Splitting it by file size alone would
leave the semantic and linking problems intact.

Sasha prioritized reuse of the common runtime on 2026-12-18. The
responsibility name `semantics` is a candidate, not a directory move
or API decision. Consult Sergey, who led the common-runtime design;
preserve his single-source principle
([DESIGN.md §13](../../doc/DESIGN.md#13-one-source-of-truth-optimize-by-substitution)).

### Proposal

Keep the existing bodies as the reference where they implement the
current FJS specification. Compile them through the existing EDAG to FAST
to IR path. Keep primitive capabilities, compiler recognition and
representation-dependent algorithms separate from executable language
operations. A native or builder-based implementation may be a measured
specialization of a shared body, not a second independent specification.
Do not change the language or IR core to make the first experiments pass.

### Tasks

- [ ] Inventory common runtime, typed members and L1 by operation:
      source of truth, callers, imports, native/primitive bindings,
      shared algorithms, missing behavior, physical representation
      assumptions and bootstrap dependencies. Link exact source and
      existing witnesses. Include the admitted member/static lists;
      distinguish absent bodies from missing compiler support.
- [ ] Try a small wrapper around an existing common body (e.g. Boolean
      or a typed numeric predicate), resolving its actual FJS imports
      through the ordinary producer. Record the FAST, plain IR Module,
      checked signatures, imports, linked IR and WASM results. Compare
      direct execution, the existing executor and WASM on a pinned head.
      Do not copy the implementation into a fixture.
- [ ] Exercise an existing `map` or `reduce` body and its helper
      imports unchanged; then exercise `runtime.dot` with own-property
      shadowing and the optional-call/argument contract. Include callback
      arguments, empty inputs, missing versus explicit undefined, identity
      observations and failures. Run on release and debug heaps;
      preserve ownership and recovery. If refused, record the smallest
      witness, exact stage and whether it is a runtime capability,
      resolver, lowering, interface or linker limitation.
- [ ] Compare ordinary source-graph resolution and lowering, separate
      IR modules with checked interface bindings, and the current L1
      merge. Use the ordinary path if sufficient; justify any extraction
      of generic linker functionality in
      [composition boundaries](../ir/todo/composition-boundaries.md).
      Do not create a special source concatenator or a new plugin
      framework. Keep FJS-specific rooting, choice of providers and
      host brackets out of generic composition.
- [ ] Demonstrate a shared family of built-ins, including closures and
      constants as required by the real runtime. Preserve static
      function identity, initialization, call/ownership signatures and
      reachable imports. The first source reuse may be a resolved graph;
      separate compilation is a distinct claim and needs its own proof.
- [ ] Compare against existing L1 performance and code size using the
      same corpus, runtime, engine and input. In particular compare the
      immutable chunked map and IR builder variants. Keep a tested generic
      baseline; substitute a proven faster path only when measured.
- [ ] Migrate the compiler's dispatch incrementally, retiring duplicate
      bodies after equivalent behavior is demonstrated. Compile the
      common runtime with the full compiler through WASM and re-run the
      self-hosting acceptance procedure. Change paths and terminology last,
      with Sergey's input and Sasha's decision.

### Acceptance

One semantic definition is used by the common-runtime executor and the IR path
for each migrated operation, or a substitution is explicitly justified.
A compiler refusal or "unsupported" exception does not count as implementing
a supported construct. Compare successful observations under the declared
identity, rendering and numerical profile; the
[language principles](../../spec/principles/README.md#failure-is-one-outcome)
already identify failures. Host payload, ownership and recovery contracts
are independent obligations. The generic path must terminate in primitive
capabilities, not recursively call itself via a lowering fallback.

No changes to the active compiler stack without coordination. Design and
witnesses can start in parallel; production migration follows the first
working compiler-through-WASM baseline and stabilization of the overlapping
PRs. No new language or representation feature is approved by this issue.

### Related

- [Common runtime](../js/todo/runtime.md) and
  [member migration](../js/todo/runtime-members.md) — existing work,
  not replaced by this issue.
- [Composition boundaries](../ir/todo/composition-boundaries.md) and
  [runtime composition](../ir/todo/runtime-composition.md) — generic
  linking and provider contracts.
- [Formal verification](../../doc/sasha-gil/ir/formal-verification.md) —
  generic baseline, refinement and a refusal inventory.
- [Current coordination](../../doc/sasha-gil/ir/after-step-7.md) —
  task order and ownership.
