# Representation algebra: typed storage

**Proposal F8**, following [resources](./representation-resources.md).
Preserve R1–R5 in [runtime contracts](./runtime-contracts.md).
No executable contract is approved.

## Baseline

[Containers](../../../fjs/ir/runtime/containers/module.f.js) stores length
and capacity at +0, kept-copy root handle plus one at +8, and Any slots
from +16. Only the initialized prefix owns items. store_owned releases
a local owner into memory; load_dup acquires another owner; drop_owned
consumes a slot owner. array_push stores before incrementing length;
growth moves words and clears the old length. These are source-read
facts, not proofs of failure atomicity.

[Functions](../../../fjs/ir/runtime/functions/module.f.js) uses the
same slot traversal: owned text at slot 0, code/length and entry metadata
at slots 1 and 2, captures from slot 3. make_crossable publishes the
final length before initializing slots, including calls to item during
capture construction. A recoverable interruption exposing unfinished
slots is an audit hypothesis, not a confirmed defect.

## Alternatives

| Model | Benefit | Limitation |
| --- | --- | --- |
| Existing marked raw slot functions | Small migration, exact control | Storage invariants remain trusted |
| Typed abstract storage provider | Generic ownership boundary, no new core former | Provider must establish memory protocol |
| First-class typed locations and state | More local static proofs | Aliasing, initialization and dynamic index complexity |

Prefer typed providers first, using existing nominal types and own/borrow.
Do not require a generic pointer or dependent type system to test the
design. A provider may be instantiated by compile-time eDSL helpers;
generic IR syntax is not assumed. Compare first-class locations only
if independent witnesses expose a concrete limitation.

## Slot state and ownership

A storage region has a stable identity, capacity and a set I of
initialized slots. Each initialized slot contains a valid T with its
actual obligations. Empty slots contain no obligations even if their
bytes match a valid token. Local owners and slot owners are disjoint.
For the first dynamic buffer use I = [0,n), 0 <= n <= capacity.
Bounds, alignment, overflow, allocation lifetime and aliasing are
independent obligations. A typed interface alone proves none of these
inside an unchecked provider.

Abstract transitions (not final signatures):
- push(own builder, own T) -> builder: transfers into empty slot n
  and publishes n+1; may return a different allocation.
- get_dup(borrow buffer, index) -> T: requires initialized index and
  duplication capability; original slot remains occupied.
- pop(own builder) -> Product<builder,T>: transfers last slot owner
  to caller and removes it from initialized prefix.
- finish(own builder) -> buffer: transfers storage authority without
  duplicating contents; no-op representation if compatible.
- destroy(own buffer): consumes storage and every contained obligation
  under an authorized policy. A linear T without automatic destruction
  requires explicit extraction/consumption or an explicit disposer.

A mutable builder is exclusive authority, not merely a counted pointer
with an own parameter. Borrowing an element must prevent invalidation
by mutation, growth or destruction for the borrow lifetime. Start with
get_dup or scoped observation; do not export arbitrary escaping element
borrows until lifetime/alias rules exist. For linear elements use pop
or a consuming iterator, not get_dup. No arbitrary overwrite of an
occupied slot: consume or return the old value first.

## Initialization and interruption

Separate logical length, allocated capacity, and initialized ownership
state. They may share a field only if the protocol proves equality at
every observation point. At every recoverable boundary each acquired
obligation must be visible exactly once to its responsible authority.

For push, writing bytes then publishing length is not inherently an
atomic ownership transition. It is sufficient if no observer/recovery
can intervene and the stores cannot fail recoverably. Otherwise require
a pending owner recorded for recovery, rollback, or a provider commit
protocol. A new header alone does not solve the gap. Fatal traps remain
distinct from recoverable failure.

For growth, destination allocation and copying do not acquire owners.
The logical transfer must retire the old ownership range and publish
the new range exactly once. During migration, either prove the region
unobservable/noninterruptible or record a partition of moved and
unmoved slots with a recovery protocol. Do not count both copies.
Borrowed aliases cannot survive relocation unless their contract
explicitly supports it.

For closure construction, use a private construction state with
initialized text, metadata and capture prefix; publish a complete
Function only when all required fields are valid. Recovery must know
about the pending allocation and its initialized owners even before
publication. Merely hiding it from clients is insufficient if heap
recount scans all allocated blocks. Compare incremental prefix,
explicit pending record and proven noninterruptible construction;
choose no new header until actual failure paths are audited.

## Structural traversal versus policy

A representation-derived traversal enumerates initialized owned
fields, not all machine words. Product traverses fields; Sum selects
the active alternative; a buffer visits its initialized prefix.
Resource tokens are leaves, not recursive expansion of pointees.
Private representations are traversed only under the appropriate
authority. The provider must establish that its storage conforms to
the shape and initialization state used by the traversal.

For Function, describe text: String, code: Code, length: integer,
entry: Code, captures: initialized sequence of Any. Keep the existing
physical layout as a witness, not a mandate. Code metadata and scratch
are not Any owners, even if bits happen to match a resource encoding.
The +8 word changes role from kept-copy root handle to worklist link;
its interpretation requires a state invariant, not a numeric test.

Follow R2: first share compile-time structural iteration helpers, with
explicit policy state and effects. No new runtime visitor ABI or
descriptor language is needed. A helper can thread a worklist state
or a unit-valued count visitor. It must preserve evaluation order,
bounded call stack and existing domain-specific effects. Do not
replace iterative release with recursive descent.

Normal release, recount and crossing are different policies.
Normal release may drop host references and enqueue newly dead heap
blocks; recount counts IR edges and has different host abandonment
semantics. Recount is not tracing GC; preserve the acyclic restriction.
Durable external roots and revocable computation roots remain distinct.
Traversal alone does not prove reclamation or recovery.

## Independent witness

A bounded buffer of OptionalFile from F6–F7, with capacity two, is
independent of FJS. Push a live File and None, pop None, pop File,
close File, destroy empty buffer. There is exactly one close.
Reject reading uninitialized slots, duplicating File, overwriting an
occupied slot without disposition, and destroying a nonempty linear
buffer without a disposer. A stale File-shaped word after pop is not
an owner. Repeat with a counted Block and verify get_dup creates
exactly one additional obligation. This is a design witness, not a test.

## Validation matrix

| Witness | Required result |
| --- | --- |
| empty buffer with stale bytes | no owned edges |
| push and pop | one transfer, no extra dup/drop |
| get_dup of counted slot | exactly one additional owner |
| get_dup of linear slot | reject |
| growth with old and new words | exactly one owner per item |
| alias survives growth or destruction | reject absent explicit guarantee |
| interruption before/after publication | explicit disposition at each recoverable boundary |
| partially initialized closure | only initialized owned fields visited |
| metadata resembles resource bits | excluded structurally |
| deep nested release | bounded call stack |
| shared acyclic child | correct edge multiplicity |
| normal versus recovery traversal | preserve distinct effects |
| independent OptionalFile buffer | no FJS-specific checker rule |

## Remaining decisions

Typed providers move memory protocol proof to a scoped boundary; they
do not establish a fully verified heap. The final validation must
compare this trust surface with current slot/root marks and a minimal
first-class location alternative. Audit actual recoverable paths,
especially closure capture access and growth, before proposing fixes.
No changes to no-Rust recovery, physical headers, ABI or checker here.
