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

### Current checkpoint (2026-12-28)

At `2a49bd1e`, C3 has a concrete owner-approved plan in
[declared shapes](../../../doc/sasha-gil/ir/declared-shapes.md).
Known bits and the additional seal veto (#4971, #5006), initial component
claims (#5027), `StringRep` (#5041), and static string layout (#5049)
are merged. This is partial C3, not the completion of generic checking
or provider compatibility. The legacy pack rule remains; steps 3–4 are
[gated separately](../../../doc/sasha-gil/ir/declared-shapes-gates.md).
The narrow provider (#5060, #5065), the hosts' direct reading (#5084)
and the narrow default of `build` (#5128) are merged; the last two landed
after `2a49bd1e`. C2 remaining, C4 and C5 need their own evidence.

The static-versus-dynamic UTF-16 witness below is not marked done here:
verify the executable coverage on the current tree before adding a
second test or closing the task.

### Original evidence (historical)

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

- [x] C0: Inventory FJS imports, IR imports, providers, representation and
  ownership assumptions, initialization, linker transformations and host
  obligations. Record supported options and baseline proofs, including
  scalar/no-runtime paths. Identify transient no-Rust adapters.
- [x] C1: Extract existing selection into a dedicated composition module.
  Preserve defaults, explicit options, L1 overrides, pass order, errors,
  reachable functions, constants, exports, literal encoding, allocation
  marks and host roots. Compare old and new outputs and behavior.
- [x] C2 (first slice): use internal typed component descriptors to check
  checked Any's Heap.type_of dependency before program linking.
- [ ] C2 (remaining): choose further requirements when a real consumer
  needs representation, recovery or exact-provider compatibility.
- [ ] Prove that an emitted static long string and a heap allocation
  with the same text expose identical UTF-16 length and units.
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

The original coordination was with #4453, #4452, step 7a and
loader/counting tasks. Today coordinate with the active declared-shapes
and narrow-string PRs before editing shared paths. Do not
take over another agent's branch or implement 7b/L3 here. Avoid refactoring
transient adapters just to preserve them. Agree sequencing for shared paths.

No core IR/checker/lifetime/emitter generalization, weakened contracts,
new backend or dynamic plugins. No merge without owner approval. Surface
observable API, behavior and sequencing decisions before each slice.

### Dependencies at 16451e0

| Consumer | FJS definitions used | Linked IR or target obligation |
| --- | --- | --- |
| FAST lowering | L0, Native and Arrays interfaces; supplied L1 bodies; concrete Any, String and Heap providers | A null runtime admits scalar signatures. A runtime without L1 admits named L0/native imports and optional error-table mapping. Both return after literal lowering. With L1, unnamed exports receive inferred Any signatures. |
| Program linker | L1 body lookup, specialized Any/String/Heap substitution, crossing wrappers | Retain reachable helpers and host entry points. Run L1 linking, record splitting, literal lifting, constant rooting, Any, String, Heap, crossing and hinted inlining in that order. Constant roots must exist across later host calls. |
| Any | Box masks and block extraction, short-string patterns, Heap interfaces, holder hooks | Checked classification requires Heap.type_of. Heap-aware drop and dup delegate according to kind. Checked/unchecked variants also need the selected holder's ownership rules. |
| Heap | L0 memory operations, IR root and count annotations | Block tokens, alignment and slot layout must agree with clients. The host brackets nested calls and recovery. Paged recount reconstructs counts from roots and allocated-block edges and cascades zero counts. Shared children are legal. |
| String | Any heap definitions and module, Heap interface, box helpers, short-string codecs | Static and dynamic long strings share access conventions. Dynamic construction requires compatible allocation, memory and release. Importing Heap's interface does not select its allocation algorithm. |
| Containers | Any.heapModules, box predicates, BigInt and number rows and functions, string size limit | Supplies holder classification and release of item/slot owners. Header lengths, slot widths, and kept-copy word agree with recovery. Memory and host container operations serve different storage domains. |
| Functions | Containers.holdsOf, header, slot and memory helpers; Any.heapModules | Function storage extends container storage and requires IR arrays. Code metadata and capture slots share the allocation. The target and host must honor callable entries and crossing ownership. |

With L1 the default is paged allocation, IR containers and IR functions.
Either debug flag selects checked Any and checked paged Heap. With
`paged: false` the same choice selects counted or release arena.
Disabling functions retains IR arrays; disabling containers also disables
IR functions. The caller supplies L1 directly, including stand-ins. The
NaNVM crossing, argument-array fallback and kept copies serve compatibility;
the worklist link of the iterative release, which a dead block now keeps in
its first slot, is independently required.

### Approved direction and open contracts

[R1–R5](https://github.com/functionalscript/functionalscript/pull/4464)
distinguish committed external ownership from revocable roots, retain the
acyclic counted policy, and distinguish storage, ownership, reclamation,
recovery and diagnostics. Each external handle needs a provider responsible
for ordinary and abnormal release. A duplicate alone cannot survive recount.
Investigate a compile-time slot walker for both a unit visitor and an
iterative worklist. Preserve the differing effects of Any.dropOf,
Containers.release_items/release_slots and Heap.eachItem/releaseItems,
recountFunctions and Heap's release_copy. Audit Functions.make_function publishing
the final length before filling captures. Recovery visibility and metadata
classification there remain questions.

At the original baseline, Claude owned durable roots, sweep/free-run interaction, root admission and
missing leave calls ([inventory](https://github.com/functionalscript/functionalscript/pull/4462),
[reproductions](https://github.com/functionalscript/functionalscript/pull/4465)).
At that baseline the architecture session owned semantic and construction contracts. Loader
L1a/L1b and target resources L2 are separate; coordinate heap brackets L3
with Claude. C1 touches provider selection only.

### Baseline

At 16451e0 the scoped from_fast suite passed 110/110. Captured SHA-256
of serialized IR, WAT, binary and WebAssembly.Module.imports for the
scalar sample and `export const f = v => [v, v]` with the existing stand-in
L1 across default, debug, arena, checked arena, functions-off and
containers-off selections. Static import comparisons and execution proofs
answer different questions. These representative programs do not establish
all provider combinations.

### C1 evidence

The program lowerer selects providers through
[composition](../from_fast/composition/module.f.js). It still resolves
imports, builds the program and runs the same specialized passes. String
illustrates the distinction between dependency kinds: it imports the Heap
interface, yet selects the actual isRef, dup, drop and kind function bodies
from Any.withHeap. Changing its allocator and changing those hook bodies
therefore impose different compatibility requirements.

The seven baseline comparisons above matched in all four outputs. Scoped
lowering proofs passed 111/111 and isolated coverage passed 10/10 modules.
The executable host cases exercised string operations, initialization,
literals, arrays, throws, whole programs, records and closures with callbacks.
Known host/recount failures from #4465 remain owned there. These samples
do not verify the proposed durable retention protocol.

At the Heap boundary the release arena bumps, treats dup as a no-op,
returns false from drop and refuses free. The counted arena tracks owners,
marks released blocks and exposes live and type_of. Paged Heap reuses storage
and recounts after interrupted calls. Checked paged Heap also validates
tagged blocks and root admission. Heap state is initialized through its
state constant before clients allocate. A common allocation signature
covers only part of these obligations.

String.withHeap declares Ref, Heap, Memory, its String interface and Units.
BigInt contributions use box predicates and the short-string packer;
their imported word operations can survive linking as target obligations.
Inspect the emitted module's imports for each program. The independent
proofs accepted in #4452 include an open linear token after a trap;
their scope excludes generic multi-interface linking and recovery policy.
The scalar binary instantiated with an empty import object and negate(17)
returned -17. The counting host's recover proof and paged model's recount
proof passed. The Wasm binary SHA-256 values, in the baseline order above,
are recorded here so another extraction can compare against the same bytes:

- Scalar — `278bdb27d5b856cce5eed7c339f27365da3a24776ec9475e3efcd5f829a7a6f6`
- Default — `12ea73c90828815e6447e329631503468d9014c08731cf6846b57482f72c156b`
- Debug — `fa44163d51d0f0508108df8089251c83e4fc831974dbe014ed6d7b75527ccd72`
- Arena — `9d5be7b68237133c8eb39b25e7345a629776e48458f29a0e9e6601a709e599ca`
- Checked arena — `f3348acb7a0280712a4c2e0aba66a81db9b9f695c7175fe69cfe2e93590123f7`
- Functions off — `b056ca041d64835dbf67b7c054f5b4e110befaaff0025202f22b458be9ff7a0a`
- Containers off — `6acc683b133ce4c41546390ae3e279cf4b1baef79640d44f083f51993d13d484`

For the program cases pass only the stand-in's l0, native and l1 fields
before applying each option. Lower the source, run lifetime and check,
then emit the Wasm and write its binary. Link requires the supplied L1
import names in program order after excluding the program-only Arrays
interface. With L1 omitted the lowerer selects signature-table exports
and skips program linking.

### C2 checked Any contract

The owner approved internal typed component descriptors. The selected
Any descriptor carries the required Heap.type_of signature from the debug
Heap interface. The Heap descriptor identifies its concrete IR module.
Composition checks that module's export list and function definition before
L1 linking and reachability pruning. It compares parameter types, ownership
and result using the IR checker's shape comparison, and checks count and
root annotations. Parameter names are local to the implementation.

The counted arena and checked paged heap provide the required function.
The release arena and ordinary paged heap are refused with a diagnostic
naming checked Any, the selected Heap and Heap.type_of. Proofs also exercise
a hidden implementation, an export without a definition and a definition
with an incompatible signature. The seven C1 output comparisons above
still match across all four outputs.

String layout, an exact implementation requirement and provider-specific
recovery guarantees remain open. Durable external ownership still needs an
executable recovery witness from the provider responsible for it.
