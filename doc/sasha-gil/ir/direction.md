# Code IR: architectural direction

Discussion with the owner, 2026-12-09; direction reaffirmed and staged on 2026-12-14. This records direction, not a new
language specification or approval of a particular implementation.

## Purpose

Code IR is intended to be a general-purpose, typed, low-level intermediate
representation. It retains precise information about values and their
use while allowing a backend to choose a concrete machine representation.
FunctionalScript is its first major application; WebAssembly and C are
its implemented compilation targets.

Functional languages are a useful source of requirements, not a boundary
on the languages the IR should serve. A PureScript backend is an example
worth exploring, not a committed project. Imperative languages should
not be excluded by design merely because the first frontend is functional.
Support for mutation, aliasing, polymorphism and other language features
must be established separately, not inferred from this intention.

## Separate mechanisms from policies

Distinguish three layers:

- Code IR: types, computations, control flow, interfaces, checking and
  transformations, including analysis of value use.
- Target backend: concrete carriers, calling conventions, instruction
  selection and platform resources.
- Source-language lowering and runtime: language semantics, value
  representations and the operations that implement them.

These are conceptual boundaries, not a proposal to move directories or
split repositories. A backend may specialize a runtime operation without
making its language semantics part of the IR.

## Modular runtime

The earlier [modular runtime memo](../wasm/modular-runtime.md) motivates
independent choices of runtime features, including string representations.
Continue that direction using typed IR modules and interfaces where
possible. A runtime implementation can itself be expressed in IR,
linked with the program and specialized or inlined before emission.

Ownership describes responsibility for a resource; lifetime describes
when it is needed; memory management describes how storage is managed.
These are related but not identical. Prefer implementing memory
management in runtime modules rather than hard-wiring a particular
allocator, heap layout or reference-counting policy into the IR.
Where compiler support is necessary, seek a general resource contract
rather than a memory-specific mechanism. The exact contract is open:
different resources may admit different operations and obligations.
This is not a claim that tracing GC, arbitrary borrowing or other
resource policies are implemented today.

An interface alone does not guarantee interchangeability. Implementations
must agree on relevant semantic, representation and ownership contracts;
some choices require replacing a compatible group of modules. Prefer
compile-time composition where it suffices. No dynamic plugin mechanism
is implied.

## Current implementation and open questions

Sealed types, imported interfaces, lifetime analysis and owned checking
are existing building blocks. The current checker also knows particular
provenance brands and address-free packs used by the FJS runtime.
Document those restrictions as they stand. Investigate whether more
general constructor or resource contracts can express them when a
concrete need arises; do not weaken the checks to obtain independence.

The boundary between built-in semantics and library mechanisms remains
open. A small semantic core is a useful candidate, but minimal syntax
is not a goal in itself. Evaluate extensions against concrete use cases,
checkability, simplicity and the cost of implementation.

## Approved next goals (2026-12-14)

For the current order and integration of these directions, see
[Common executable semantics](#common-executable-semantics-2026-12-18).

The [no-Rust roadmap](./no-rust.md) established the runtime-in-IR direction.
Production host stabilization and closure of its remaining tasks precede
further runtime migration. Running programs without Rust WASM is distinct
from compiling and running the full FJS compiler through the IR/WASM path;
the latter was not yet demonstrated at that date. See the dated status in
[README.md](./README.md#current-priorities-2026-12-28) for later milestones.

**Near term (B):** remove source-language encoding knowledge from generic
IR checking without weakening provenance or ownership guarantees. Enable
independently defined abstract runtime types and checked static composition
of compatible providers. Prefer existing sealed types, typed interfaces and
match where sufficient; use the V1–V3 experiments to justify any extension.

**Long term (C):** general resource contracts, including non-memory and
non-duplicable resources, and typed storage with explicit initialization and
ownership obligations. This is direction, not approval of a particular type
system or implementation.

The [V3 independent-provider experiment](./representation-v3.md) shows that
existing sealed identities, `match` and lifetime checks can compose two
independent packet providers while preserving typed boundaries. Its external
`bits` bridge exposes physical representation to ordinary importing clients;
its disjointness check is an experimental composition helper, not a generic
IR checker guarantee. Providers and declared representation contracts remain
trusted: neither their metadata nor the emitted WASM carrier authenticates
construction. On 2026-12-14 the owner approved evaluating a *small static representation
and authority contract* with a composition-private bridge. Ordinary clients
must not gain an unchecked cast or public carrier projection. Retain sealed
types, match and lifetime; defer first-class packed/encoded types until an
executable witness requires them. The exact contract, privacy mechanism,
verification obligation and production implementation remain open;
this 2026-12-14 decision did not itself approve migrating production
`Any`. The later, separate owner decision in
[declared-shapes.md](./declared-shapes.md) supplies the route; it does not
authorize weakening the ownership checks or skipping the steps 3–4 gates. Resource ownership and live-reference validation are
separate from word classification.

See [abstract value construction](../../../fjs/ir/todo/abstract-value-construction.md),
[runtime composition](../../../fjs/ir/todo/runtime-composition.md) and
[resource contracts](../../../fjs/ir/todo/resource-contracts.md).
Neither a second frontend nor a new memory policy is scheduled by this note.

## Common executable semantics (2026-12-18)

The owner prioritizes reuse of Sergey's common runtime and member bodies
after the compiler-through-WASM milestone. This restores the intent of
the [original L2 design](../wasm/l2-design.md), now against the modular
IR runtime rather than the old host L0 ABI. The proposed term
`semantics` denotes executable language operations and built-ins, not
all of FJS semantics and not the IR core. Names, directories, interface
shape and the final migration sequence remain decisions for the owner,
with Sergey's input.

Build on the existing `lower` producer of IR modules, without inventing
a second IR. Use the common runtime as a concrete consumer that motivates
the [composition boundaries](../../../fjs/ir/todo/composition-boundaries.md)
work. Do not conflate linking resolved FJS source graphs with separately
compiling IR modules. Runtime providers implement value and resource
contracts; the generic IR must not gain FunctionalScript-specific
representations, identities or semantic operations.

The [reuse task](../../../fjs/todo/reuse-common-runtime-in-ir.md) owns
the FJS-facing investigation. The B/C representation and resource
directions remain: independent provider and non-memory resource
witnesses constrain any generic composition contract. The
[formal verification plan](./formal-verification.md) gains a concrete
first consumer: shared executable semantics as the baseline against
which lowering specializations are justified. The 2026-12-18 task order is
in [coordination](./after-step-7.md#current-priorities-2026-12-18); see
[the index](./README.md#current-priorities-2026-12-28) for the newer status.

## Reader's guide

The [guide](../../../fjs/ir/guide/README.md) addresses technically literate
programmers, including visitors unfamiliar with compiler construction.
Explain the problem before the mechanism; define specialized terms on
first use; use small examples and link to implementation and proofs for
further reading. Separate the general IR, its compilation target, and
the FJS application. Describe implemented behavior in the guide, design
rationale here, and unfinished tasks in TODOs.
