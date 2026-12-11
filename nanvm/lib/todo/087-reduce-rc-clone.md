## 87. Borrow `Any` for read-only operations

**Priority:** P3
**Status:** wip

### Problem

The original inspection APIs consumed the operand even when they only read
it. Callers that retained a value, or read it from a borrowed container,
had to clone it first. Cloning and dropping an owned string, bigint or
container can increment and decrement a reference count.

Inspection matches on `&Any` to borrow a payload in place. A match on an
owned `Any` can move its payload. Coercions and arithmetic still consume
operands and can require a clone at a borrowed call site.
[Value API](../src/vm/any/mod.rs) · [Coercion dispatch](../src/vm/dispatch.rs).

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
- [x] Verify value semantics and operand reuse with tests that count
      value and payload clones during borrowed inspection.
      [Inspection tests](../src/vm/any/inspection_test.rs).
- [ ] Extend borrowing to coercions and arithmetic where it simplifies their
      ownership contract; assess borrowed binary operators and verify errors.
- [x] Emit direct local borrows for conditions, logical negation, `typeof`,
      and `instanceof` in the Rust serializer.
- [ ] Compare representative workloads if claiming a performance improvement,
      including callers that retain operands and callers that can move them.
- [x] A call borrows its callee and its arguments: a slot of a frame or of
      the arguments is read by reference, a value is called by reference,
      and the Rust serializer writes both as borrows at a call
      ([where the clones are](#where-the-clones-are)).
- [ ] An inspection borrows a slot. A condition, `typeof`, `!` and
      `instanceof` over a parameter or a capture still read a copy.
- [ ] A call borrows an immutable local in place wherever it reads one. A
      local read before a later expression operand is a copy today, since
      that expression can write a loop's slot and the serializer does not
      tell a slot from a definition there.
- [ ] Member access borrows its receiver.

`is_nullish`, `is_nan`, truthiness, type checks, equality, and formatting
inspect borrowed values. `defined` borrows for the check before returning
ownership. Consuming coercions and arithmetic remain available for
ownership transfers. The Rust serializer borrows a local in place when an
inspection reads it and evaluates other inspection operands once.

Native Rust now elides top-level aliases of immutable locals and moves a final
unconditional read into a closure frame or array. Slot snapshots, repeated
operands and reads after a module-level memo retain their clones.

A call reads its callee by reference: `call`, `call_args`, `call_slice` and
`call_refs` take `&self`. A slot of a frame or of the arguments has two
reads. `item` and `Any::argument` return a value to keep. `lend` and
`Any::lend_argument` lend it as a `Cow<'_, Any>`, since a static array holds
descriptors and has no value to lend. The Rust serializer lends a slot to a
call, as its callee or as an argument, and reads the runtime the same way.

### Where the clones are

The compiler compiled to Rust and built in release mode is 3 to 20 times
slower than the same compiler under Node. A profile of it compiling
`fjs/types/list/module.f.js`, 18 seconds and 9,074 samples:

| Where the time goes | Share |
| ------------------- | ----: |
| `Any` cloned and dropped | 21.5% |
| the compiler's own generated code | 16.0% |
| calls: argument reads, frames, dispatch | 15.8% |
| member and index access | 13.8% |
| operators and coercions | 12.5% |
| `malloc` and `free` | 8% |
| arrays, objects and strings built | 6.5% |

Five sixths of the time is in the VM, and the largest part of that is
reference counts. With call stacks, on `fjs/types/btree/find/module.f.js`,
a clone is made by

| | Share of the time in `Any::clone` |
| --- | ---: |
| a read of a slot, `Values::item` | 43% |
| generated code, `.clone()` | 32% |
| an array or an object being built | 14% |

A slot of a frame or of the arguments is read as an owned value, and most
reads only look at it. The compiler as Rust has 37,823 reads of a frame slot
and 18,597 of an argument. Of its 15,159 calls of a value, 12,158 clone the
callee out of a frame slot to call it, since a call consumes its callee, and
9,205 arguments are read as a copy, lent to the call and dropped. Member
access takes its receiver owned in 19,383 places.

### Related

- [Rust Unpack dispatch](./089-rust-unpack-dispatch.md) — the existing dispatch
  design and a separate proposal for compile-time operation tags.
