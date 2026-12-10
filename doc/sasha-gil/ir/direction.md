# Code IR: architectural direction

Discussion with the owner, 2026-12-09. This records direction, not a new
language specification or approval of a particular implementation.

## Purpose

Code IR is intended to be a general-purpose, typed, low-level intermediate
representation. It retains precise information about values and their
use while allowing a backend to choose a concrete machine representation.
FunctionalScript is its first major application; WebAssembly is its
current compilation target.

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

The [no-Rust roadmap](./no-rust.md) remains the immediate implementation
priority. It is an opportunity to exercise modular runtime construction,
not a prerequisite to generalize every FJS-specific mechanism. Neither
a second frontend nor a new memory policy is scheduled by this note.

## Reader's guide

The [guide](../../../fjs/ir/guide/README.md) addresses technically literate
programmers, including visitors unfamiliar with compiler construction.
Explain the problem before the mechanism; define specialized terms on
first use; use small examples and link to implementation and proofs for
further reading. Separate the general IR, its compilation target, and
the FJS application. Describe implemented behavior in the guide, design
rationale here, and unfinished tasks in TODOs.
