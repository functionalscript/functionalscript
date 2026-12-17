# Function values and throws in the IR

**Priority:** P1
**Status:** wip

Step 3 of [the no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md#the-order).
The design and its six choices are in
[functions.md](../../../doc/sasha-gil/ir/functions.md); the tasks below
follow its recommended options, which the owner has not picked yet.

### Problem

Program-built function values and local calls now live in the IR by
default. Host calls still go through NaNVM's `call` and its adapter's
`invoke`, with arguments built in a NaNVM array; thrown values are still
kept by NaNVM.
`callMany` is the slowest benchmark program relative to JavaScript
([no-rust.md](../../../doc/sasha-gil/ir/no-rust.md#the-order) has the
figure).

### Tasks

- [x] **`code_bits` and `code_at`**: a code value as its table index and
  back, in a module that defines a sealed type.
- [x] **The block and `call`, behind a flag** (choices 1, 2
  and 6): `make_function`, `frame`, `text` and `length` for kind nibble
  13, laid out as an array's block; `call` dispatches on the callee's
  nibble, a `call_ref` of the local entry for an IR function; the
  lowering builds frames and arguments in the IR heap; function constants
  are rooted; a host proof.
- [x] **`callLocal`** (choice 4): add it to the benchmark with an empty
  budget.
- [x] **The crossing** (choice 3): the block keeps a second word, the
  wrapped `cross.code.*` entry, beside the local one; an IR function that
  crosses into NaNVM becomes NaNVM's `make_function` of that wrapped
  entry, never the local one, and a crossed frame, kept for `===`;
  `frame` reads either kind of `self`.
- [x] **Measure and switch the default**: programs make their function
  values in the IR heap unless `functions: false`; `callLocal`'s budget
  is empty by default.
- [ ] **Later: a positional entry** (choice 2, option B), measured on
  `callLocal`.

The thrown value stays NaNVM's until no-Rust step 7 (choice 5): then
`throw` roots it in the Heap, sets a pending flag and traps, and both hosts
ask `heap.has_thrown()` and take it with `heap.take_thrown()`.
