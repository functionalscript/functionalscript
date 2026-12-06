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
- [ ] **The block, behind `functions: true`** (choices 1 and 6):
  `make_function`, `frame`, `text` and `length` for kind nibble 13, Any's
  hooks, `release` and the recount; a host proof on both hosts.
- [ ] **`call`** (choice 2): dispatch on the callee's nibble, `call_ref`
  for an IR function, an IR arguments array for an IR callee; add
  `callLocal` to the benchmark with an empty budget (choice 4).
- [ ] **The crossing** (choice 3): an IR function that crosses into
  NaNVM becomes NaNVM's `make_function` of the same code and a crossed
  frame, kept for `===`; `frame` reads either kind of `self`.
- [ ] **Measure and switch the default.**
- [ ] **The thrown value in the Heap** (choice 5): `throw` roots it and
  traps, and both hosts take it with `heap.take_thrown()`.
- [ ] **Later: a positional entry** (choice 2, option B), measured on
  `callLocal`.
