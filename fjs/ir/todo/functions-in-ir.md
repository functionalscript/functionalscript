# Function values and throws in the IR

**Priority:** P1
**Status:** open

Step 3 of [the no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md#the-order).
The design and its six choices are in
[functions.md](../../../doc/sasha-gil/ir/functions.md); the tasks below
follow its recommended options, which the owner has not picked yet.

### Problem

Every function value that a program makes is a NaNVM object, every call
goes through NaNVM's `call` and its adapter's `invoke`, with the
arguments built in a NaNVM array, and a thrown value is kept by NaNVM.
`callMany` is the slowest benchmark program relative to JavaScript
([no-rust.md](../../../doc/sasha-gil/ir/no-rust.md#the-order) has the
figure).

### Tasks

- [ ] **`code_bits` and `code_at`**: a code value as its table index and
  back, in a module that defines a sealed type.
- [ ] **The block and `call`, behind `functions: true`** (choices 1, 2
  and 6): `make_function`, `frame`, `text` and `length` for kind nibble
  13, laid out as an array's block; `call` dispatches on the callee's
  nibble, a `call_ref` of the local entry for an IR function; the
  lowering builds frames and arguments in the IR heap; function constants
  are rooted; a host proof.
- [ ] **`callLocal`** (choice 4): add it to the benchmark with an empty
  budget.
- [ ] **The crossing** (choice 3): the block keeps a second word, the
  wrapped `cross.code.*` entry, beside the local one; an IR function that
  crosses into NaNVM becomes NaNVM's `make_function` of that wrapped
  entry, never the local one, and a crossed frame, kept for `===`;
  `frame` reads either kind of `self`.
- [ ] **Measure and switch the default.**
- [ ] **The thrown value in the Heap** (choice 5): `throw` roots it, sets
  the pending flag and traps; both hosts ask `heap.has_thrown()` and take
  it with `heap.take_thrown()`, and fall back to NaNVM's `has_thrown` and
  `thrown` for a bigint row's throw until step 6.
- [ ] **Later: a positional entry** (choice 2, option B), measured on
  `callLocal`.
