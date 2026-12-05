# BigInt in the IR

**Priority:** P2
**Status:** open

Step 6 of [the no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md#the-order).
It needs only the paged heap, which is merged, and is independent of
steps 2 to 5.

### Problem

Every bigint is a NaNVM object, and these `fjs:l1-native` rows
([native/module.f.js](../native/module.f.js)) are NaNVM's:
`bigintEquals`, `bigintLess`, `bigintAdd`, `bigintSubtract`,
`bigintMultiply`, `bigintDivide`, `bigintRemainder`, `bigintShiftRight`,
`bigintAnd`, `bigintNegate`, `bigintToNumber`, `stringToBigInt` (which
also makes each bigint literal) and `bigintToString`. BigInt's `length`
in `fjs:l0` is NaNVM's too. The `bigSum` benchmark is many times slower
than JavaScript ([no-rust.md](../../../doc/sasha-gil/ir/no-rust.md#the-order)
has the figure measured on 2026-12-04).

### Tasks

- [ ] Design note: a short bigint in the box (tag bit 0, as
  runtime-in-ir.md's `kind` table reserves) and a long one as limbs in a
  block of kind nibble 10
  ([long-strings.md, choice 3](../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).
  It should cover limb width, sign, normal form, and the size limit that
  NaNVM enforces today.
- [ ] Short bigints: the arithmetic rows without the heap, falling back
  to limbs on overflow.
- [ ] Long bigints: add, subtract, negate, multiply, then divide and
  remainder, then shift and `and`.
- [ ] Comparisons and length: `bigintEquals`, `bigintLess` (whose operands
  may be of mixed kinds, as L1 calls it) and BigInt's `length` in
  `fjs:l0`.
- [ ] Conversions: `bigintToNumber`, `stringToBigInt` and
  `bigintToString`. `stringToBigInt` and `bigintToString` share their
  digit loops with the [number rows](./number-rows-in-ir.md), whichever
  step lands second.
- [ ] Crossing: a long IR bigint that reaches NaNVM is copied, as a long
  string is.
- [ ] The import budget: `bigSum` calls nothing.
