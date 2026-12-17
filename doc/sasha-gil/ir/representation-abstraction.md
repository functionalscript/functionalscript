# Representation algebra: abstraction and composition

**Proposal F5**, following [physical products](./representation-algebra.md)
and [encoded sums](./encoded-sums.md). No executable contract is approved.

## Existing boundary

Today String and BigInt are subsets of the sealed Any, not independent
nominal types. Any's interface supplies carrier, variants, kind, copy
variants and count hooks. String's implementation uses Any's definition
for its own checking. See [Any](../../../fjs/ir/runtime/any/module.f.js).
The current single Defines and specialized linking limitations are tracked
in [composition boundaries](../../../fjs/ir/todo/composition-boundaries.md).
This proposal does not implement generic linking or change the host ABI.

## Separate identity, representation and authority

A nominal type identity is its defining interface and type name, not
its word width or a hash of its layout. A selected physical implementation
has a representation contract: carrier, conservative set of possible
words, and the resource interface needed to preserve its obligations.
The logical identity alone does not establish ABI compatibility.

Compare three models:

| Model | Benefit | Cost |
| --- | --- | --- |
| Fully transparent representation | Direct composition and projection | Clients depend on internal fields and may bypass abstraction |
| Fully opaque representation | Maximum implementation freedom | No generic proof of encoded composition from carrier alone |
| Opaque operations with checked representation summary | Composition without exposing constructors | Summary validation and compatibility become explicit obligations |

Prefer investigating the third. Compiler knowledge of a representation
does not grant source terms authority to construct or decompose it.
The summary is derived from the authoritative type definition where
possible, not an independently maintained layout DSL.

For a selected implementation of T, export a conservative numeric
encoding set E(T) containing every valid word. It may hide fields
and overapproximate the actual set. Disjoint E sets suffice for
encoded sum composition. Overlap of summaries means the proof fails,
not necessarily that the actual encodings overlap. A more precise
summary, different encoding or explicit tagged representation may help.
A summary is never evidence that arbitrary matching bits form a valid T.

A checked defining module must establish its summary for every
introduction path, including literals, imports and resource providers.
An external provider without a checked body needs an explicit trusted
contract. A declaration alone is not a proof. F6–F7 must settle
acquisition and release authority before resource summaries are usable.

## Visibility and permissions

| Operation | Ordinary client | Defining implementation | Composition checker |
| --- | --- | --- | --- |
| Call public operations | yes | yes | checks |
| Construct through public factory | yes | yes | checks |
| Inspect physical fields | no by default | yes, subject to typing | may inspect definition |
| Introduce from raw bits | no | only justified introduction | checks, not runtime authority |
| Inject valid T into declared sum | yes | yes | proves compatibility |
| Narrow declared sum to T | yes | yes | preserves existing value |
| Narrow T to private physical variant | no by default | yes | checks visibility |

A private representation may be known to the compiler without being
a public source-level type. Public logical alternatives and private
physical alternatives are distinct. Exposing a public predicate does
not automatically expose private fields.

## Independent components and composition

Illustrative notation, not a proposed final syntax:

    module String:
        export abstract String
        representation String = encodedSum(Short, Static, Heap, Host)
        export length(String): u32

    module BigInt:
        export abstract BigInt
        representation BigInt = encodedSum(Short, Heap, Host)

    module Any:
        export abstract Any
        representation Any = encodedSum(Number, String, BigInt, ...)

The composition module uses the selected implementations' checked
summaries and public resource interfaces. Injection transfers a valid
String into Any; narrowing recovers that same String, not a newly
sealed value. Neither operation grants Any authority to manufacture
String from a word. A public Any alternative must explicitly identify
its payload type; coincident bit sets do not establish nominal equality.

Independent witness: two modules define opaque pure PacketA and PacketB,
each a 32-bit word, with top nibble A and B respectively. A third module
defines Packet = encodedSum(PacketA, PacketB). Clients can inject and
narrow without knowing payload fields. Replacing PacketB with a layout
using nibble A invalidates the disjointness proof; changing it to a
two-word carrier invalidates the no-op composition. Neither change
requires a Packet-specific rule in the checker.

## Layout selection and ABI

Distinguish three stages:
1. Logical interface checking, with nominal identities and public operations.
2. Static composition with selected physical implementations, validating
   carriers, encoding summaries and resource contracts before lowering.
3. Target binding of emitted code to matching providers.

A separately compiled caller that relies on a concrete encoding cannot
be bound to an arbitrary implementation of the same logical interface.
Require matching physical contracts at the boundary or an explicit
adapter. Exact matching is a conservative initial policy; a weaker
compatibility relation is future work. WASM signature equality alone
does not establish this contract.

A change from inline/heap String to heap-only String can preserve the
logical interface while requiring recomposition of Any and regeneration
of classifiers. If its new words are a subset of the old reservation,
some clients might remain compatible, but do not promise this without
checking ownership, dispatch and ABI assumptions. A two-word String
cannot be injected into one-word Any without conversion, boxing or
changing Any. Do not silently insert any of these.

Physical layout identity includes field positions, widths, encoding
and relevant nominal payload identities. Logical equality of product
fields is insufficient for a no-op conversion. Optimizations may change
private representations only if all affected uses and boundaries are
updated and observable behavior is preserved.

## Recursive dependencies

Array and Function may contain Any in memory while Any contains their
tokens. A finite physical token representation must not recursively
expand its pointee layout. Separate representation dependencies from
storage and resource-operation dependencies. Reject unguarded recursive
inline expansion; do not reject a finite token solely because its
pointee refers to the enclosing type. Initialization order, hook
reachability and cyclic resource graphs are separate questions.
No generic module linker or cyclic ownership policy is specified here.

## Validation obligations

| Witness | Expected |
| --- | --- |
| Independent PacketA/B composition | no runtime-specific checker rules |
| Client accesses private field or raw constructor | reject |
| Valid public injection and narrowing | same word, same obligations |
| Different nominal type with identical bits | no implicit conversion |
| Overlapping conservative summaries | refuse unproved composition |
| Changed carrier or incompatible provider | reject or explicit adapter |
| Recursive Array token with Any storage | finite representation |
| Recursive inline product without indirection | reject |
| Inline private implementation into client | preserve authority and recheck |
| Imported provider lies about summary | outside static proof; explicit trust boundary |

Inlining must not turn privileged introduction into an unrestricted
client operation. Preserve checked origin or recheck under the original
authority; the exact mechanism remains open.

## Open decisions

The three-stage model is a conceptual boundary, not a new mandatory
pipeline. Compare concrete interface syntax, implementation selection
and authority tracking with current Defines/only before choosing an API.
A complete scalar Any partition (including canonical NaN) remains a
validation obligation. Resource summaries, ownership-preserving
composition, external authority and conditional obligations are F6–F7.
No executable proofs, ABI migration or performance measurements here.
