## 87. Borrow `Any` for read-only operations

**Priority:** P3
**Status:** wip

### Problem

The original inspection APIs consumed the operand even when they only read
it. Callers that retained a value, or read it from a borrowed container,
had to clone it first. Cloning and dropping an owned string, bigint or
container can increment and decrement a reference count.

Inspection now borrows the concrete `Any`. A callback to `Any::with_unpacked`
can read the variant in place. Consuming conversions can still move the
payload out with `Unpacked::from(value)`. Coercions and arithmetic use
owned dispatch and can still require a clone at a borrowed call site.
[Borrowed inspection](../src/vm/any/mod.rs) · [Owned conversion](../src/vm/any/from.rs) · [Dispatch](../src/vm/unpacked.rs).

### Proposal

Use `&self` and `&Any` where an operation only reads its operands. Keep
the representation behind the operation so storage can evolve without
changing its callers.

Consider reference operator implementations so callers can write `&a + &b`.
Keep ownership-taking paths where they transfer values into containers,
captures, or results, or let a conversion reuse an owned value. Clone at the
point an independent owned value is actually needed.

Measure workloads with both borrowed and owned operands before making
performance claims.

### Tasks

- [x] Audit `Any` operations and their callers for borrowing versus ownership
      transfer; choose a small first scope of inspection operations.
- [x] Design and implement borrowing through the VM inspection path.
- [x] Convert inspection operations and their consumers together, removing
      clones rather than relocating them; support logical negation of `&Any`.
- [x] Verify value semantics and operand reuse with tests that count clones
      and owned unpacking on concrete values during borrowed inspection.
      [Inspection tests](../src/vm/any/inspection_test.rs).
- [ ] Extend borrowing to coercions and arithmetic where it simplifies their
      ownership contract; assess borrowed binary operators and verify errors.
- [x] Emit direct local borrows for conditions, logical negation, `typeof`,
      and `instanceof` in the Rust serializer.
- [ ] Compare representative workloads if claiming a performance improvement,
      including callers that retain operands and callers that can move them.

`is_nullish`, `is_nan`, truthiness, type checks, equality, and formatting
inspect borrowed values. `defined` borrows for the check before returning
ownership. Consuming coercions and arithmetic remain available for
ownership transfers. The Rust serializer borrows a local in place when an
inspection reads it and evaluates other inspection operands once.

Native Rust now elides top-level aliases of immutable locals and moves a final
unconditional read into a closure frame, array or call. Slot snapshots, repeated
operands and reads after a module-level memo retain their clones.

### Related

- [Rust Unpack dispatch](./089-rust-unpack-dispatch.md) — the existing dispatch
  design and a separate proposal for compile-time operation tags.
