# No-Rust programming steps

2026-12-09. Source inspection at main 8071a6ce73a655e066b12b732354ebfd0d467d81.
Companion to [the roadmap](./no-rust.md) and [loader TODO](../../../fjs/ir/l0/host/todo/one-loader.md).
No execution results claimed. #4440 reconciles the earlier baseline;
#4452 investigates independent IR separately. Do not change core IR
semantics for this plan. No merge without owner approval.

## B0: establish the combined baseline

Run the existing benchmark proof, number and bigint proofs, host
container/function/crossing proofs on one revision. The declared
benchmark budget has empty init and nine empty run sets; callMany
lists begin_array, call, drop_ref, dup_ref, push, seal. These are
expectations, not newly measured results. benchmark/proof.mjs wraps
WASM imports, excludes admission and keep, and calls read/drop directly
after the export. Add separate phase observations for instantiation/init,
admission, export, result conversion/release and recovery. Record static
Module.imports independently. Preserve the existing exact-set assertions.
Do not count JS host operations as Rust merely because their ABI names
match; distinguish actual Rust execution from legacy ABI use.
Check oversize and mixed bigint residuals separately from benchmark
inputs. No claim that an empty observed budget implies standalone load.

## L1a–L2: loader

Follow the loader TODO. L1a codec and L1b host loading can be implemented
independently of host-call design. L2 supplies memory/table/globals and
trap services without Rust. Do not change representation, ownership,
heap policy or native fallback semantics during these refactors.
Keep scratch and data disjoint, data_base aligned, and table indices
consistent with active element segments. Verify static data, nonzero
scratch, memory growth, indirect calls, init and misuse diagnostics.
Use a JS-only instantiation witness, not a NaNVM instance with unused calls.

## 7a: inventory and contract before implementation

Read runtime/functions/module.f.js, runtime/containers/module.f.js,
runtime/bigint/module.f.js, runtime/string/heap.f.js,
from_fast/link/module.f.js, l0/module.f.js, l0/host/types.ts,
l0/host/count/module.mjs and the NaNVM host adapter. For each boundary
record producer, representation, consumer, borrowed/owned arguments,
result owner, normal release, failure release, nested-call behavior,
and actual import names. Pin the source revision. Current anchors:

| Boundary | Current source evidence | Required investigation |
| --- | --- | --- |
| Host admission | admitHostObjects after init; host own | Arrays, nested objects, bigint oversize, alias/identity and failure |
| Host call | functions call falls back to Functions.call with nanvm_copy of IR args | Borrowed callee/args, owned result, thrown value, argument conversion |
| IR function export | nanvm_function / nanvm_made_function, make_crossable | Frame/text ownership, callback lifetime, re-entry |
| IR containers | nanvm_copy / nanvm_object / nanvm_item | Recursive crossing, shared values, temporary owners |
| Bigint/string | nanvm_bigint, Words/Units makers, form-2 string fallback | Host admission and residual length/oversize cases |
| Linker | linkAny roots crossing helpers; linkCrossing wraps exports and calls | Actual last consumers, never-cross short results, hook reachability |
| Recovery | heapHostNames enter/leave/note_throw/recover/root/park/unroot | Root set, outermost frame, parked references, thrown owner |

The inventory must include refused or unsupported cases. Do not invent
a new host ABI before identifying actual needs. Review with owner:
host value identity/lifetime, callbacks retained beyond an export,
oversize bigint policy, failure contract. Preserve current semantics
until decisions are made.

## 7b1: host call without NaNVM argument arrays

Start with callMany and a scalar JS callee. Specify the narrowest
boundary for passing arguments/results without NaNVM container makers.
Compare an IR-array reader with an explicit argument view; choose only
after checking existing layout and ownership. Evaluate a borrowed-input contract for the duration of the call and
an owned or copy result; verify against current signatures and obtain
owner agreement before changing the boundary.
Do not expose raw heap addresses beyond their lifetime. Avoid holding
memory.buffer views across callbacks that may grow memory.
Test zero/multiple arguments, repeated calls, scalar results, then
strings/bigints/arrays/objects, shared references and nested callbacks.
Record legacy calls removed and new JS services separately. callMany
must no longer require NaNVM argument-array construction; do not delete
legacy budget entries until the measured run confirms removal.

## 7b2: host functions and callback boundary

Move function metadata/frame/text/length and callable adapters only
as required by the new call path. Verify host function admission,
IR function export, re-entry and retention/release of callbacks.
Check identity within the supported contract; do not silently promise
identity across independent admissions. A callback must keep its
captured owners alive until released. Test nested calls, repeated
invocations, growth of memory and failure during conversion.
Keep old adapters until the last supported consumer is migrated.

## 7b3: thrown values and brackets

Follow the existing functions design: distinguish a language throw from
misuse and engine trap. Establish an explicit ownership handoff for the thrown value, including
which roots or duplicated owners may coexist and when each is released. Trace normal return, host throw, IR throw,
nested callback throw, caught/rethrown values and failure while
admitting or converting a value. Do not use a NaNVM handle as the
permanent thrown-value root. Decide the precise host handoff with the
owner before implementation. Verify subsequent successful calls.
No change to exception mechanism or checker semantics.

## L3: heap-only recovery

Preserve the chosen recount policy: recovery only when no live frames
remain. Audit enter/leave/note_throw/recover and root/park/unroot.
Do not recount during a nested callback or free a live outer owner.
Test a rooted constant surviving a failure, unreachable allocations
reclaimed, shared references, thrown value surviving until consumed,
nested failure and subsequent successful execution. Observe root counts
and heap state with existing debug proofs. Compare with current host
behavior; do not treat an empty JS cell set as proof of heap safety.
Exception-based recovery remains a separate experiment.

## 7c–7d: retire crossings after their last consumers

Remove nanvm_* helpers, linkCrossing wrappers, NaNVM-specific parking
paths and form-2 fallbacks only when the inventory and execution show
no remaining product consumer. Distinguish obsolete crossing adapters
from durable rooting obligations: retained callbacks, live outer frames,
constants and pending thrown values may still need roots. Do not remove
root/park/unroot operations merely because their original NaNVM consumer
has gone; demonstrate equivalent ownership and recovery first. Check bigint oversize/length, host arrays, metadata,
literal makers, native fallback and Ref rows before removal. Do not
prematurely remove withHeap or opt-out paths still used by proofs.
Keep NaNVM VM work independent; decide optional differential host
after standalone execution works.

## 7e: representation ownership and exit proof

Identify the authoritative NaN-box definitions and obtain an owner decision
on retaining NaNVM as an optional differential host. If retained, test
agreement at the adapter boundary.

Default emitted programs instantiate and run with no Rust-built WASM.
Demonstrate admission and results in both directions, host calls,
callbacks, throws and recovery. Assert actual imports and permitted
JS services, not merely observed benchmark names. Record each phase
budget, ownership/leak checks and semantic comparisons. Test a clean
environment that does not load the Rust module. Document any remaining
optional differential test dependency. No broad import pruning unless
needed for this exit.

## Delivery and handoff

B0, L1a, L1b, L2 and 7a can be separate small PRs; L1a is done (the
[layout codec](../../../fjs/ir/wasm/layout/module.f.js)). L2 must coordinate shared
host globals with counting-state-in-fjs; do not bundle that state-machine
refactor into L2. For the independent branches, coordinate shared files
before parallel work. 7b1–7e (including roadmap L3 after 7b) are ordered by demonstrated dependencies,
not fixed PR counts. Claim the relevant TODO on a draft branch before
coding. Follow AGENTS.md, nested instructions and doc/SESSION.md.
Use repository type checking, scoped tests, compile and required
coverage for authored FunctionalScript. Record unavailable checks as
pending. Preserve session trailers. Keep the programming plan current
as proofs land; do not duplicate #4440 or independent examples #4452.
