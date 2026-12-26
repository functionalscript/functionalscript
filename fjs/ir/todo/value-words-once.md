## A value's words, stated once for the C and the WASM emitters

**Priority:** P3
**Status:** open

### Problem

What a value of a type *is* on a machine is a statement about the IR, and
[`c`](../c/module.f.js) and [`wasm`](../wasm/module.f.js) each state it:

- **`scalars`** is the same function in both, its comment included: a
  product is its fields' scalars, each named `name.k`, and `unit` and
  `never` have none.
- **A scalar's word.** `wordType` and `ctype` in `c` and `scalar`, `width`
  and `signed` in `wasm` answer one question, which word holds this scalar:
  32 bits where the range `fits(32)`, else 64; signed where the range
  holds a negative integer; a float for `f64` and `f64c`; a sealed value
  in its carrier; a sum's tag and a code's index in 32 bits. The two
  differ only in the last step, the spelling: `uint32_t` against `i32`.
  They already disagree in how they get there. `wasm` opens a brand with
  `brandWidth`, `c` with `asInt`.
- **The word an integer operator runs in.** `operator` in both picks 64
  bits where the result or an operand does not fit 32, and for a shift
  whose count may reach 32. The C emitter's comment says "as WASM's
  does": the rule is copied by hand, and the two must agree or the
  backends compute different values.
- **The operators that erase.** Both list `unseal`, `release`,
  `code_bits`, `code_at`, `code_unit_of`, `unit7_of`, `id6_of`, `as` and
  `seal` as an operand passed through in some type, one name at a time.
  The lists are not the same list: `c` passes a brand's introduction
  through as the result's type, `wasm` as the operand's. Whether that is
  one rule spelled twice or two rules is not written anywhere.

`compareIn` in [`fjs/ir`](../module.f.js) is the precedent: the word in
which two ranges compare exactly was a fact each emitter needed, and it
is exported once and read by both.

[One pass pipeline](../../../doc/sasha-gil/ir/pass-pipeline.md) shares
what the emitters prepare of a program: its literals, its data segment,
its codes. This issue is the other half, what they know of a type, and
neither depends on the other.

### Proposal

A module beside the emitters, `fjs/ir/word`, that both import:

- `scalars(name, t)`, as it is.
- `wordOf(carrierOf)(t)`, a scalar's word as data:
  `{ kind: 'int', bits: 32 | 64, signed: boolean } | { kind: 'float' }`,
  where `carrierOf` answers a sealed type's carrier. `c` maps a word to a
  `_CType` and `wasm` to a `ValType`, each in one small function.
- `operatorWord(name, result, ints)`, the bits an integer operator runs
  in, with the shift rule inside.
- `erased(name, type, args)`, the type that an erasing operator passes its
  operand through as, or `null` for an operator that computes.

`definition` for a sealed type's carrier comes from
[shared stage facts](./shared-stage-facts.md), which already asks for
`definitionOf`.

### Drawbacks

- The C emitter takes a table of sealed types and the WASM emitter the
  interfaces; `carrierOf` hides the difference, and the pipeline's
  `Ready` may later remove it.
- The emitters' proofs reach these facts through whole programs today.
  The new module needs its own cases.

### Tasks

- [ ] `fjs/ir/word` with `scalars` and `wordOf`, and its proof; both
      emitters import them.
- [ ] `operatorWord` and `erased`; `operator` in each emitter reads them.

### Related

- [Shared stage facts](./shared-stage-facts.md) — the same kind of fact,
  for the stages before the emitters.
- [One pass pipeline](../../../doc/sasha-gil/ir/pass-pipeline.md) — one
  preparation of a program for both emitters.
