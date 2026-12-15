# Resource contracts: next independent witnesses

Direction C research, not an approved language change. Baseline
e943c732112ea668d9a1ac3d12911aed6b9fb8c3. Read
[existing independent examples](../../../fjs/ir/todo/independent-ir-examples.md)
and [resource contracts](../../../fjs/ir/todo/resource-contracts.md)
first. This is a delta to those results, not another resource test suite.
Related: B1 #4637, composition authority #4649, N4 #4629.

## Existing evidence and priority

The ledger/token/holding fixtures already execute a non-heap resource
contract through a trusted external interface, with a live table and
ordered events. Borrow, transfer, branches and loops work; repeated
close, use after close and normal abandonment are refused. The ledger
uses memory to implement its bookkeeping; the resource policy is not
heap reference counting.

The existing findings identify three independent limitations:
a defining IR module cannot implement a linear close with release;
ordinary sum/product resource composition is restricted; traps may
abandon live owners. WASM binding also erases ownership. Do not repeat
these findings as new discoveries or fix them in this investigation.

## R1: provider-side terminal operation

Reuse token and ledger. First pin the existing checker rejection and
its exact stage. Compare a trusted external close with a defining
module close of the same nominal type and owning signature.

The desired contract (pseudocode, not new syntax):

    open() -> Token
    peek(borrow Token) -> u32
    close(own Token) -> unit

On normal completion, close must consume the nominal owner and
discharge exactly the corresponding resource in the ledger.
Unseal alone observes bits and is not a consuming operation.
Current release is restricted to specialized counted hooks/slots;
do not assume an owning signature makes a raw-bit observation consume
the value. Check existing operations before proposing an extension.

Record the smallest accepted and rejected provider bodies. If no
defining-module terminal operation can be expressed, stop at that
boundary. Do not fake a dup hook, add an unchecked cast, or replace
the resource with an integer in the consumer interface.

## R2: indirect transfer

The independent examples leave non-heap resource call_ref execution
open. Reuse the trusted token interface and ledger. Pass a callable
with an owning Token parameter, execute a transfer and close, and
assert the event trace and empty live table. Compare direct and
indirect calls before/after inlining. Refuse a borrowed argument to
an owning callable, repeated consumption, and use after transfer.
Check exact emitted imports and callable signatures.

R2 is independent of R1 and can proceed with the existing trusted
external provider. It is the smallest new executable witness.

## R3: optional owner, after O2

Compare a logical optional resource with a sealed encoded optional
resource. Existing ordinary Sum restrictions are already documented.
Do not add a new sum former. Investigate whether existing sealed
variants and match preserve one owner through both branches, including
the empty case. An empty linear variant may itself require explicit
consumption; do not infer copyability from its tag.

This depends on the O2 evidence for consuming nominal conversion.
If R1 blocks the provider implementation, keep a trusted external
provider control and record the limitation rather than extending IR.

## Observable semantic oracle

For each new execution, record resource domain, identity, and ordered
open/peek/transfer/close events. Transfer is a logical responsibility
transition, not necessarily a runtime call. A host ledger can observe
open/peek/close; it cannot infer a static owner transfer merely from
unchanged bits. Check that distinction using IR proofs.

Use two independent ledger instances as a domain negative control:
equal token numbers do not establish the same resource identity.
Do not pass raw tokens across instances in the supported path.
A deliberately wrong binding is a trusted-boundary control, not
evidence of a checker bug. No new cross-instance admission mechanism.

## R4: abnormal exit and storage (deferred)

Existing trap leak and throwing-path refusal are baseline evidence.
Do not alter the no-Rust recovery policy. Later compare explicit
cleanup, host recovery and resource-specific failure contracts with
normal-path linearity. Typed storage, partial initialization and
resource traversal are separate follow-ups after the basic terminal
operation and optional-owner evidence. No storage implementation here.

## Decision gate

R1 and R2 are next, with R3 conditional on O2. Keep pure packet
composition separate from real resource accounting. A successful
packet move does not prove resource transfer or cleanup. A successful
external ledger does not prove that the IR can implement its provider.

Only after these witnesses compare a narrowly scoped trusted terminal
operation, a general consuming representation boundary, or retaining
external provider contracts. None is approved by this note.
No changes to core types, checker, lifetime, emitter, linker, runtime,
production Any or String/BigInt checks. No new executable results
are claimed in this source-analysis note.
