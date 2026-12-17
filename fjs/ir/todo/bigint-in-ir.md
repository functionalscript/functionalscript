# BigInt in the IR

**Priority:** P2
**Status:** open

Step 6 of [the no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md#the-order).
It needs only the paged heap, which is merged, and is independent of
steps 2 to 5.

### Problem

A short bigint is held in the box, and Any's IR module answers its rows
([runtime/bigint](../runtime/bigint/module.f.js), #4345). Every other
bigint is a NaNVM object, and these `fjs:l1-native` rows
([native/module.f.js](../native/module.f.js)) are NaNVM's for it:
`bigintEquals`, `bigintLess`, `bigintAdd`, `bigintSubtract`,
`bigintMultiply`, `bigintDivide`, `bigintRemainder`, `bigintShiftRight`,
`bigintAnd`, `bigintNegate`, `bigintToNumber`, `stringToBigInt` (which
also makes each bigint literal) and `bigintToString`. BigInt's `length`
in `fjs:l0` is NaNVM's too. The `bigSum` benchmark is many times slower
than JavaScript ([no-rust.md](../../../doc/sasha-gil/ir/no-rust.md#the-order)
has the figure measured on 2026-12-04).

### Tasks

- [x] Design note ([bigint.md](../../../doc/sasha-gil/ir/bigint.md)): a short bigint in the box (tag bit 0, as
  runtime-in-ir.md's `kind` table reserves) and a long one as limbs in a
  block of kind nibble 10
  ([long-strings.md, choice 3](../../../doc/sasha-gil/ir/long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).
  It should cover limb width, sign, normal form, and the size limit that
  NaNVM enforces today.
- [x] Short bigints: the arithmetic rows without the heap, falling back
  to limbs on overflow (#4345).
- [x] Long bigints: add, subtract, negate, multiply (blocks of type
  `0x50`, kind nibble 10, in
  [runtime/bigint](../runtime/bigint/module.f.js)), then divide and
  remainder (Knuth's algorithm D over the IR's unsigned `div` and `rem`),
  then shift and `and`.
- [x] Comparisons and length: `bigintEquals`, `bigintLess` (whose operands
  may be of mixed kinds, as L1 calls it) and BigInt's `length` in
  `fjs:l0`.
- [x] Conversions: `bigintToNumber`, `stringToBigInt` and
  `bigintToString`, so bigint literals are made in the IR.
- [x] Reuse bigint's IR functions `dec_digits`, `dec_put`, `dec_string`
  and `digit_unit` in number formatting (#4405), through the combined
  Any module's `self` calls, not a direct source-module import.
- [ ] Review remaining shared decimal formatting and parsing code in the
  [number rows](./number-rows-in-ir.md), including nine-digit chunk
  handling. The shared IR helpers do not settle this broader task.
- [x] Crossing: every IR bigint that reaches NaNVM becomes a NaNVM bigint
  while NaNVM still holds values (until step 7). A long one is copied, as a
  long string is. A short one (tag bit 0) stays IR-only on the
  `linkCrossing` **export** path only (**never-cross** short results;
  counting host and the NaNVM JS host's `read` already read the box;
  NaNVM's Rust `unbox` has no short-bigint pattern). Import arguments and
  `cross.code.*` results still cross via `nanvm_bigint`. A short bigint
  pushed into a NaNVM container, or handed to `bigintLess` with a value of
  another kind, still becomes a NaNVM bigint via Any's `nanvm_item`
  (`Words.make_bigint`); the bigint rows have no Native fallback since
  no-Rust 7c3. A long one's limbs are read in place
  by `Words.make_bigint`. Since S2 step 2b nothing crosses: `nanvm_bigint`
  and `nanvm_item` are gone, and the host reads a short bigint itself.
- [x] The import budget: `bigSum` calls nothing (B2a never-cross short
  export). Residual: optional `linkBigInt` (B2d).
- [x] IR-owned zero-divisor throw for divide / remainder: `Functions.throw`
  of `RangeError: Division by zero` (same text Native's `fail` records),
  no Native call on IR short or IR-long÷0 paths (B2b).
- [x] Admit host bigints once, at entry (no-Rust 7e5, D9): the host writes
  a long one's limbs into a block of the IR heap (`host_big_count` /
  `host_big_sign` / `host_big_limbs`, `big_alloc` / `big_finish`) and
  refuses one past NaNVM's limit there. Every row reads only bigints of
  the IR (`ensureIr` and `bigint_length` misuse any other); `bigint_admit`
  and the L0 `BigInt.length` import are gone. Long decimal literals are
  read in the IR too, past the limb bound included.
- [ ] Later cleanup (Sasha, 2026-12-06): move the bigint rows out of
  Any's IR module into a sibling module that `linkBigInt` links, as
  `linkString` links String's, redirecting the same `Native.bigint*`
  calls; Any keeps only the hooks that know every box (`kind`, `same`,
  `dup`/`drop`, release, the recount, the crossing), and the moved rows
  reach Any's helpers through an interface. No lowering change
  ([bigint.md, choice 6](../../../doc/sasha-gil/ir/bigint.md#6-where-the-rows-live)).
