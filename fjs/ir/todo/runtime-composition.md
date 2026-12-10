## Runtime component composition

**Priority:** P3
**Status:** wip

### Problem

The FJS lowerer selects compatible runtime implementations by construction.
IR imports express some dependencies; FJS imports, shared layouts, hooks
and specialized linker transformations express others. Matching signatures
does not establish representation or semantic compatibility.

Aim for fine component boundaries even with one implementation.
Orthogonality is desirable, not mandatory. Exact implementation dependencies
are legitimate. Composition is static, before emission.

### Current evidence

- [Lowerer](../from_fast/module.f.js) selects Any and Heap variants using
  debug, checkedKind, paged, containers and functions.
- [Linker](../from_fast/link/module.f.js) has a shared private merge
  operation and specialized passes. String assumes matched modules arrive
  by construction; Heap checks members and retains host roots.
- [String](../runtime/string/heap.f.js) imports Heap's interface and Any
  definitions, plus shared box helpers.
- [Any](../runtime/any/module.f.js) defines carrier, variants, hooks and
  literal encoding. Containers and functions extend it.
- [Heap](../runtime/heap/module.f.js) has ordinary and debug interfaces;
  debug adds type_of and live. Allocation tokens and alignment are
  representation obligations beyond signatures.

See [modular runtime](../../../doc/sasha-gil/wasm/modular-runtime.md)
and [architecture direction](../../../doc/sasha-gil/ir/direction.md).

### Proposal

Separate interface, implementation and composition. Express dependencies
on interfaces, capabilities, representations, ownership protocols or exact
implementations as appropriate. Prefer typed FJS values and explicit
factory parameters to a manifest language, registry or version solver.
A fixed dependency need not become an artificial extension point.

Move selection to a composition root outside lowering. Validate requirements
before linking. Preserve existing entry points and options initially.
Descriptor shape, identity, package API and component boundaries remain
owner decisions.

### Tasks

- [ ] C0: Inventory FJS imports, IR imports, providers, representation and
  ownership assumptions, initialization, linker transformations and host
  obligations. Record supported options and baseline proofs, including
  scalar/no-runtime paths. Identify transient no-Rust adapters.
- [ ] C1: Extract existing selection into a dedicated composition module.
  Preserve defaults, explicit options, L1 overrides, pass order, errors,
  reachable functions, constants, exports, literal encoding, allocation
  marks and host roots. Compare old and new outputs and behavior.
- [ ] C2: Propose the smallest typed component contract expressing actual
  dependencies, including exact providers and capabilities. Validate missing
  providers, incompatible representations/protocols and missing capabilities
  before linking. Negative proofs must exercise real mismatches. Descriptors
  do not prove arbitrary implementation semantics.
- [ ] C3: Extract shared representation definitions where justified, starting
  with box/string contracts. Preserve authoritative tags, literal encoding,
  block layout and allocation token assumptions, trusted constructors,
  provenance and ownership checks. Avoid cosmetic file splitting.
- [ ] C4: Analyze withHeap/withArrays/withFunctions assembly. Propose finer
  components for kind dispatch, duplication, release and traversal. Implement
  owner-approved slices only. Preserve reachability, initialization, nested
  calls and recovery. Defer generic linker changes to composition-boundaries.
- [ ] C5: Verify supported compositions and meaningful refusals. Document
  adding a single-implementation component, replacing a provider and
  expressing exact dependencies. Record limitations; retire the TODO when done.

### Acceptance and coordination

Small stacked PRs; follow repository tsc, compile, scoped test and coverage
requirements. Compare actual emitted imports, representative WAT and
behavior. Exercise affected scalar, string, bigint, container, function,
heap/debug, callback and recovery cases. Report unrun checks explicitly.

Coordinate with #4453, #4452, step 7a and loader/counting tasks. Do not
take over another agent's branch or implement 7b/L3 here. Avoid refactoring
transient adapters just to preserve them. Agree sequencing for shared paths.

No core IR/checker/lifetime/emitter generalization, weakened contracts,
new backend or dynamic plugins. No merge without owner approval. Surface
observable API, behavior and sequencing decisions before each slice.
