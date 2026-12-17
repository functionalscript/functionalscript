# Values, representations and resources

Two values may occupy the same machine word and still permit different
operations. An unsigned integer can be added to another integer; a
handle identifying a resource may instead need to be passed to a
function that knows how to use it. Code IR keeps these distinctions
visible before the backend chooses machine instructions.

## A type is not a carrier

A carrier is the machine representation used to pass or store a value.
Consider an unsigned byte and an unsigned 32-bit integer. Both can use
a WASM `i32`, but their ranges differ. Adding two bytes needs at most
nine bits; adding an unsigned 32-bit integer and a byte can need 33.

The [emitter proofs](../wasm/proof.f.js), under `integers`, exercise both
cases. The second addition extends its operands to `i64` before adding.
The range describes the result of the computation, not a request to
perform arithmetic modulo the carrier width. See [emission](./emission.md)
for the actual instruction sequences and signedness rules.

A product describes several values together. It need not allocate an
object: the WASM emitter flattens its fields into machine values. A sum
describes one alternative and its payload. Neither construct alone
prescribes a heap layout.

## Hide a representation behind an interface

Suppose a runtime provides access to a resource identified by an integer
handle. A client should be able to use the resource without knowing
which integer identifies it, or how the runtime stores its state.

A sealed type names a type in an interface. Its public description can
include variants and operations on it, without making its carrier an
ordinary integer in the client's type system. A defining module has
controlled operations for crossing that boundary. The emitter's
`narrow` [proof](../wasm/proof.f.js) uses a sealed type carried by an
`i32`: sealing and unsealing need no machine conversion in that case.
The distinction matters to the checker even when it costs no instruction.

The current interface description includes a WASM carrier. This is a
concrete target contract, not a claim that all representations are
already independent of the target. See [types.ts](../types.ts) for
`Sealed` and the sealed-type interface description.

## Responsibility is different from representation

A resource may need an action when its owner is finished with it.
That action could release storage, but the idea is not restricted to
memory. Consider a handle with operations to inspect it, acquire another
owner, and release an owner. This is an illustrative contract, not an
additional runtime API.

| Use | Responsibility |
| --- | --- |
| Borrow a handle | The caller remains responsible; the callee may use it within the borrow's lifetime. |
| Transfer an owner | The callee takes responsibility; the caller cannot use the consumed owner again. |
| Duplicate a counted owner | The duplication operation supplies another owner, not necessarily another allocation. |
| Release a counted owner | The release operation consumes one owner. |

Copyable values need no ownership bookkeeping. A counted sealed type
declares duplication and drop hooks; some of its variants may be
copyable. A linear sealed type has neither hook: an owner must be
transferred rather than implicitly copied or discarded on a normally
completing path.

The [owned checker proofs](../check/owned/proof.f.js) exercise transfers,
borrows, duplicates and rejection of repeated consumption. The
[lifetime pass](./lifetime.md) inserts the operations required by
ordinary IR; the owned checker checks the resulting obligations.
A failing path is different from a normal return: a trap can abandon
live owners. These checks alone do not establish runtime recovery.

## What the contract does not prove

The checker does not prove that an arbitrary implementation of a
duplication hook actually preserves a resource, or that a drop hook
correctly releases it. Those are obligations of the implementation.
Raw carrier bits do not by themselves establish ownership or provenance.

The current IR has specialized rules for introducing brands, sealing
counted values, and moving owners through memory slots and roots.
See [the checker](./checker.md) and the declarations of `counts`,
`slot`, `root` and `extractsCodeUnits` in [types.ts](../types.ts).
These rules support the current runtime; they are not a general
mechanism for arbitrary resource policies.

The useful distinction is between the obligations checked at each use
of a value and the operations that implement those obligations.
A different allocator or resource implementation may fit the same
contract, but compatibility must be established, not assumed.

[Back to the guide](./README.md)
