# Literals in the IR

**Priority:** P2
**Status:** open

Step 4 of [the no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md#the-order).
It is independent of steps 2 and 3, and small.

### Problem

A program builds each string literal at start-up through NaNVM's
`String.make_string` ([l0/module.f.js](../l0/module.f.js), `literal` on
`any`), so every literal is a NaNVM string. Each use then counts a NaNVM
reference through `dup_ref` and `drop_ref`. In the Collatz demo these
are most of the calls that still reach Rust.

### Proposal

- A literal that a short box holds
  ([short-strings.md](../../../doc/sasha-gil/ir/short-strings.md)) becomes
  that box, a constant with no call.
- A longer literal becomes a static block in the data segment, laid out
  as an IR string's block, under the `s` (static) bit of the box that
  [runtime-in-ir.md](../../../doc/sasha-gil/ir/runtime-in-ir.md#open-questions)
  keeps unused. `dup` and `drop` skip a static box, and `free` and the
  recount never see one.

### Tasks

- [ ] Choose the `s` bit's place and its rule in Any's `isRef`, `kind`,
  `dup`, `drop` and `same`, and in the debug heap's `check` (a static box
  names no heap block). Today `isRef`'s mask leaves the `s` bit out, so
  `kind` would read a static box as a scalar. Write the choice into
  runtime-in-ir.md.
- [ ] Emit short literals as constant boxes.
- [ ] Emit long literals as static blocks, and prove `concat`,
  `substring`, `unit` and the crossing on them.
- [ ] The import budget: start-up calls no `make_string`.
