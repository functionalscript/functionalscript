# Representation algebra: resource composition

**Proposal F6–F7**, conditional on [abstraction](./representation-abstraction.md).
No executable contract is approved.

## Baseline and scope

[types.ts](../../../fjs/ir/types.ts) already distinguishes own and borrow
parameters, sealed linear and counted types, copy variants, counts new/dup/drop,
slot and root contracts. The independent witnesses recorded in
[resource contracts](../../../fjs/ir/todo/resource-contracts.md) establish
that defining a linear close through release, resource sums and product
parameters are not generally supported, and a trap can abandon an owner.
Do not infer support from type declarations alone. This checkpoint proposes
rules, not a completed audit of every checker path.

## Three separate judgments

A valid representation, a valid resource token and permission to consume
an owner are distinct. Model a live owner by a ghost obligation alpha
associated with a resource domain and token identity. Ghost obligations
are proof bookkeeping, not runtime fields, and do not require unique
runtime bits. Two owners of a counted resource may have equal bits.
A borrow is permission to observe a valid value for a bounded lifetime,
not a second obligation. No arbitrary integer-to-token cast is allowed.

Resource identity is provider-specific; neither bit equality nor a
numeric range proves liveness. The checker proves conservation of
obligations relative to provider contracts, not correctness of an
external OS, allocator, reference counter or recovery implementation.

## F6: introduction and elimination authority

Compare (A) extending counts/new and release syntax, (B) general typed
provider boundaries, (C) scoped raw-carrier authority. Prefer exploring
B with C only at the provider boundary; A is the migration control.
Reuse sealed nominal identity and existing own/borrow modes where
possible. No new generic Resource former is required by these examples.

A resource interface may have acquisition, optional duplication and
consumption operations. Illustrative signatures:

    open(path: Path): File
    read(borrow f: File): Bytes
    close(own f: File): unit

    alloc(size: Size): Block
    dup(borrow b: Block): Block
    drop(own b: Block): unit

Acquisition introduces an obligation on successful return; duplication
introduces a distinct obligation while retaining the original; consumption
discharges the input obligation on normal return. Transfer preserves
the obligation, including through calls and returns. An ordinary function
returning an owned value may transfer an existing owner, not necessarily
acquire a new one. Do not label every owned return as counts:new.

A typed external provider is a trust boundary. A checked wrapper must
conserve its obligations. If a provider must use raw carriers, allow
only explicitly scoped acquisition/consumption authority associated
with that nominal domain and operation. Compare a typed pending token
with the existing immediate seal(counts:new(...)) restriction. A pending
token must not be copyable or silently abandoned; its initialization
and rollback belong to F8. Borrowing raw bits never grants introduction
authority. Inlining must preserve authority, not widen it.

A linear type has no duplication capability. Distinguish explicit
consumption (close) from permission to insert implicit destruction.
A linear resource may have an explicit close and still require the
program to choose when to close it. A counted type may authorize
automatic dup/drop under existing lifetime policy. Do not infer
automatic destruction solely from the presence of a consuming function.
Copy types have no obligations.

## F7: compositional obligations

For a product, obligations are the disjoint multiset union of its
fields' obligations; packing transfers them, not their raw bits alone.
For a sum, obligations are those of its active alternative. This is
a conditional judgment, not a requirement to allocate a runtime flag.
Encoded and tagged sums share these logical rules.

Borrowed projection does not acquire an owner and cannot outlive its
source. Consuming projection must either transfer all fields by
destructuring or explicitly dispose of the remaining obligations.
Start with whole-product destructuring; partial moves and field
reinitialization are optional later extensions. Do not duplicate a
linear field to implement ordinary projection.

Injection transfers the payload obligation unchanged. Narrowing
refines the same binding and obligation, never a second owner.
A match binder is an alias or a transfer, not a copy by default.
The false branch excludes the tested alternatives. At joins, require
compatible live/moved states for reachable paths; returned sums can
carry different active obligations without inventing a common owner.
Loop backedges obey the declared ownership shape; a loop may replace
a resource only by consuming or transferring the old one.

A product or sum is copy only if every possible contained alternative
is copy. Generic duplication is available only when every possible
active obligation can be duplicated; automatic destruction likewise
requires authorization for every possible active obligation.
A narrowed subset may have stronger capabilities. Dispatch invokes
only the active alternative's provider. Recursive storage is opaque
behind its token: do not recursively derive drop through pointee types.

### Optional linear file

    OptionalFile = encodedSum(None, File)
    if f is File:
        close(f)
    else:
        unit

This requires a reserved None encoding disjoint from all valid File
tokens; if the provider cannot guarantee one, use an explicit tagged
sum. Both branches discharge their actual obligations. The original
binding cannot be reused as OptionalFile after the join; normalize
consumption of the empty alternative at the join without a runtime drop.
A borrowed OptionalFile cannot be closed. Dup of the full sum is
refused, even though None alone is copy. A new owner may be returned
in a sum without acquiring another one at injection.

### String and Any

Short and static String alternatives may be copy only if their
representation and lifetime contracts establish no release obligation.
Heap and host String alternatives may have different provider domains.
Any composes these with other alternatives; its dup/drop can dispatch
by the proven discriminator. A linear alternative would prevent
unconditional Any duplication; do not silently give it counted
semantics. The current FJS Any need not include File.
Existing root_constant, same, kept-copy and recount semantics are
not derived merely from a sum definition.

## Failure boundaries

Normal-path conservation is not a guarantee of cleanup on trap.
For recoverable failure, each live obligation must have an explicit
disposition: retained by caller, transferred to a recovery authority,
or released by a specified mechanism. A consuming call that can fail
must specify whether ownership was transferred before failure; a
single fails bit alone does not establish this. Until a protocol is
specified, conservatively refuse new recoverable paths with unresolved
linear obligations. Fatal traps/misuse may abandon obligations under
the existing contract; do not advertise guaranteed cleanup.

Preserve the approved runtime directions: durable external retention
distinct from revocable computation roots, counted acyclic policy,
separate host release authority. Do not replace the no-Rust recount
strategy or claim it recovers arbitrary File handles. Nested calls
and recovery require provider-specific proofs. F8 handles storage
transfer and partial initialization, not a universal recovery algorithm.

## Validation matrix

| Witness | Expected |
| --- | --- |
| raw integer with valid token bits | cannot introduce owner |
| acquisition then transfer through packed product | one obligation |
| counted dup with identical bits | two obligations, two releases |
| optional linear file, both branches | no extra copy or drop |
| duplicate optional file or close borrowed file | reject |
| destructure product of two linear resources | both obligations transferred |
| discard one linear field by projection | reject |
| mixed copy/counted sum narrowed to copy | no count operation |
| consume in one arm then reuse after join | reject |
| loop replacement without consuming old owner | reject |
| indirect call with mismatched own/borrow contract | reject |
| provider fails during consuming call | explicit disposition or reject |
| inline raw provider wrapper | no widened authority |
| independent non-heap provider | no FJS-specific rules |

These are proposed witnesses, not executed tests. Exact syntax,
borrow escape rules, authority representation, failure effects and
integration with lifetime remain open. No executable changes.
