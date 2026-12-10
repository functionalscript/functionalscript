# Runtime semantic contracts

2026-12-10. Investigation. R1–R5 approved by the owner on 2026-12-10; other decisions remain open.
Source baseline: main 16451e0206c5936e5e55d507f374c2967f433752.
Related work: #4463 (composition mechanism), #4462 (host inventory),
#4452 (independent IR proofs). No new execution evidence in this note.

## 1. Separate mechanism from obligation

A component can have a single implementation. Composition is static;
no runtime dispatch or generic plugin framework is required. A matching
interface signature is necessary but may not establish representation,
ownership, initialization or recovery compatibility.

Distinguish semantic operations, value representation, storage access,
ownership policy, traversal, recovery and host adaptation. These are
responsibilities, not a prescribed directory or module count.

## 2. Current coupling

In runtime/string/heap.f.js, block, checked and unitsOf depend on the
box encoding, type 0x40, alignment, UTF-16 layout, allocation returning
a first owner and Heap.check. They do not directly depend on the
recount algorithm. A different allocator is compatible only if it
preserves the required token, access, validity and ownership contracts.

In runtime/any/module.f.js, dupOf and dropOf distinguish host and IR
references. dropOf calls Heap.drop and, on the last owner, invokes the
kind-specific released handler before Heap.free. moduleOf assembles
the sealed Any definition and hooks.

In runtime/heap/module.f.js, releaseItems and recountFunctions know
IR reference classification, container length/capacity, slots at +16,
the +8 kept-copy/worklist word and release_copy. Recovery therefore
depends on FJS representation and legacy host adaptation, not just
allocation. Normal release and recovery have distinct traversal paths.

The two paths need not execute identical actions: normal release may
drop a host reference that recovery must not drop under the current
host protocol. Share structural knowledge where possible, not blindly
the effectful release procedure.

## 3. Candidate traversal boundary

A representation component could describe which initialized fields
contain owned references and how to identify their resource domains.
The policy decides when to visit them and what effects to perform.
A raw word that happens to look like a reference is not evidence of
an owned edge. Construction, partial initialization, static storage,
metadata and worklist scratch must be accounted for.

Alternatives:
- Keep specialized Heap implementations coupled to each representation.
  Simple now, but duplicates knowledge and limits independent choices.
- Generate specialized traversal terms from shared typed FJS helpers.
  Preserves static composition and permits inlining; recommended first
  investigation, not a commitment to a descriptor API.
- Use an IR traversal interface with explicit operations. Useful if
  independent providers need it; assess call overhead and ownership
  expressibility before introducing it.

Do not require traversal for every resource policy. An arena with a
bounded lifetime may not reclaim individual blocks, and an opaque
non-memory resource may have no child edges.

## 4. External ownership and recovery

A live owner and a recovery-visible owner are distinct concepts.
Heap.root records bits in a slot; Heap.dup changes a count. Neither
operation alone defines a portable external retention contract.

enterLeaveRecover revokes slots whose admit ids lie in mark+1..=at.
Thus a root created while a host callback retains a value during a
computation may be revoked on a later throw, even though the host
still owns it. This is a source-derived risk, not an executed proof.
Creating roots before enter handles pre-admitted arguments but not
arbitrary retention during callbacks.

Distinguish computation-scoped obligations, which can be abandoned,
from durable external obligations, which survive interruption until
released or explicitly transferred. Physical tables, slot flags,
promotion and transfer timing are implementation alternatives.
Root creation must not silently duplicate or consume an owner:
specify that handoff and failure behavior explicitly.

Witness: enter, invoke host, retain IR value, return, throw, recover,
use retained value, release. Also test two owners, nested catches,
failure during retention and repeated recovery. A retained value
must remain valid even when its creating computation fails, if
retention was committed. The owner must decide the commit boundary.

Do not assume recovery is safe after arbitrary engine traps.
Specify recoverable failures and instance invalidation separately.

## 5. Review of D1–D10 in #4462

All recommendations are provisional.

| Decision | Recommendation and qualification |
| --- | --- |
| D1 | Borrowed IR array through readers initially; avoid exposing layout. Argument view is a semantic capability, not necessarily an array forever. |
| D2 | Borrowed args and owned result; distinguish copied JS values from retained IR references; specify durable transfer and failure. |
| D3 | Per-admission memo as candidate; decide identity and aliasing semantics, including cycles and repeated crossings, before changing behavior. |
| D4 | Explicit retain/release; optional finalizer adapter, never required for deterministic release. |
| D5 | Size limit belongs to implementation/profile, not abstract BigInt semantics; owner decides observable failure and fallback. |
| D6 | Explicit thrown-value ownership handoff; a root plus flag is one implementation. Distinguish host throws and engine traps. |
| D7 | Representation definitions authoritative in their component; do not assume Any must own all layouts. |
| D8 | Keep optional NaNVM differential host while useful; standalone proofs must not depend on it. |
| D9 | Eager admission is a candidate, not a universal requirement; resolve identity, cycles and conversion failure first. |
| D10 | One bracket protocol; loader or adapter may implement it. Define nested recovery and initialization boundaries. |

## 6. Coordination and proof obligations

Claude: investigate host-held roots and durable retention before
committing callback migration. Do not assume the existing mark rule
already handles retention during calls.

Codex: keep representation dependencies explicit in composition.
Avoid a second descriptor system for traversal; investigate shared
helpers only after the current composition inventory.

Cursor: loader provides target services and may implement bracket
protocol; do not bake FJS layouts into generic target infrastructure.

Independent proofs should distinguish resource hooks from actual
resource effects, and static imports from observed calls.

Next: inspect the complete recount walk, ordinary container release,
host-reference release and initialization paths; compare arena and
paged policies; refine the compatibility matrix and owner decisions.
No executable changes or new tests have been made.

## 7. Recount is not tracing collection

At the baseline, recountFunctions.recount calls walk(0), mark_roots,
walk(2), walk(1). It resets counts, counts root slots, counts edges
from every allocated block (including abandoned blocks), then releases
zero-count blocks and cascades decrements through release_block.
An unreachable cycle can retain nonzero counts. The documented FJS
acyclicity assumption is therefore a compatibility condition, not a
universal property of IR. Do not extend admission to cyclic host
objects without deciding how to reject or represent cycles.

Normal release (Containers.functionsOf.release_items and release_slots)
uses holder and block to dispatch and calls Any drop for other values.
Recovery release (Heap.releaseItems) uses isIrRef and holdsRefs and
ignores host cells. Containers.release_copy drops the unrooted copy;
Heap.release_copy only unroots it. These effects differ deliberately
under the current host recovery assumptions. Shared traversal must
preserve this distinction. A host function handle provider needs its
own abandonment contract; merely ignoring non-IR references is not a
general solution.

Both release worklists reuse the +8 kept-copy word. Removing the
legacy copy must not accidentally remove scratch needed for iterative
release. Compare retaining a scratch field, an external worklist, or
another bounded-stack traversal before changing layout.

## 8. Existing heap policy comparison

Source: runtime/heap/module.f.js, exports module, counted, paged,
checkedPaged. All expose the common Heap operations; debug variants
add diagnostic operations. This is signature compatibility, not equal
resource behavior.

| Provider | Allocation and ordinary release | Recovery | Diagnostics |
| --- | --- | --- | --- |
| module (release arena) | bump allocation; dup no-op; drop false; free traps | mark/slot revocation, no recount | address extraction |
| counted (debug arena) | bump allocation; counts and logical free, no block reuse | mark/slot revocation, no recount | checked live blocks and type |
| paged | paged allocation and reuse; counted release | recount and cascade | release checks |
| checkedPaged | paged allocation and reuse; counted release | same recount with checked operations | tagged tokens, live and type_of |

An arena can satisfy an allocation/access contract without satisfying
a prompt-reclamation or recount contract. In particular, no-op drop
must not be advertised as deterministic release of external resources.
A debug arena is not a recovery-equivalent substitute for checkedPaged.

## 9. Candidate compatibility dimensions

| Dimension | Consumer obligation | Provider obligation |
| --- | --- | --- |
| Carrier and token | construct only authorized values | matching encoding and provenance |
| Storage | respect alignment, bounds and initialization | stable valid access for promised lifetime |
| Ownership | balance transfers and copies | implement the advertised copy/release policy |
| Traversal | describe initialized owned edges, not arbitrary words | visit them with domain-appropriate effects |
| Graph shape | obey admitted graph restrictions | reclaim graphs in the supported class |
| Recovery | identify surviving owners and safe points | preserve those owners and reclaim as promised |
| External resources | specify retention and transfer commit | deterministic release or explicitly weaker policy |

These are semantic dimensions for #4463, not a new descriptor schema.
An exact provider dependency is valid when a consumer requires its
specific behavior. Do not promise a Cartesian product of choices.

## 10. Approved architectural decisions

R1: distinguish durable external retention from revocable computation
roots. Recommend yes; physical representation remains Claude's task.

R2: share representation-level slot traversal through compile-time
helpers first, preserving separate normal/recovery effects. Recommend
investigation before any interface or layout change.

R3: keep acyclic graph restriction for the current counted policy;
define rejection of unsupported cyclic admission rather than silently
accepting leaks. No generic cycle collector in this workstream.

R4: describe arena and paged recovery capabilities separately. Do not
require all providers to implement identical reclamation guarantees.

R5: treat host handles as a separate resource domain with explicit
normal and abnormal release obligations. Decide the actual protocol
with the host-boundary workstream.

The owner approved R1–R5 on 2026-12-10 as architectural direction, including investigation rather than implementation for R2. D1–D10, concrete APIs, layouts and implementation sequencing remain open. No new execution evidence or code changes.

## 11. Construction and traversal compatibility

Source-read at the baseline: Functions.make_crossable allocates a block,
publishes header(count,count), clears the kept-copy word, stores owned
text, writes two code metadata words, then loads and stores captures.
Heap.eachItem visits every slot below the published length. Its isIrRef
filter must not mistake code metadata for a reference. Ordinary release
uses Any classification for non-holder slots.

This exposes two distinct obligations:
- Non-reference metadata must be excluded structurally or have a proven
  encoding disjoint from reference classification.
- At every recoverable interruption, traversal must see only initialized
  owned edges. Publishing the final length before capture initialization
  needs a proof that no recoverable failure can expose unfinished slots,
  or a construction protocol that tracks initialized slots.

This is an audit question, not a confirmed defect. In particular,
do not assume allocation or every trap is recoverable. Inspect frame
item access, duplication, allocation reuse and host failures before
choosing a fix.

A candidate shared helper should accept the representation's initialized
slot range and an effect/state transition supplied by the policy.
It must support a stateful iterative worklist as well as a unit-valued
mark visitor. Do not replace the worklist with recursive calls.
No new IR interface is necessary to investigate this.

## 12. Acceptance criteria for follow-up work

R1: committed external retention survives a failed creating computation;
multiple independent owners release independently.
R2: shared structural knowledge preserves existing normal and recovery
effects, bounded call stack and initialization invariants.
R3: unsupported cyclic admission is rejected or otherwise explicitly
handled; shared acyclic children are not mistaken for cycles.
R4: composition distinguishes storage compatibility from reclamation
and recovery guarantees; a matching signature is not sufficient.
R5: each resource domain has an identified normal and abnormal release
authority, with no double release or silently abandoned obligation.

These are review criteria, not instructions to modify active branches.
Coordinate with #4462 and #4463. No implementation authorization follows
from approval of R1–R5.
