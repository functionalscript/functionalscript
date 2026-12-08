# Number rows in the IR

**Priority:** P2
**Status:** wip

Step 5 of [the no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md#the-order).
It is independent of steps 2 to 4.

### Problem

These `fjs:l1-native` rows, which NaNVM's Rust answers
([native/module.f.js](../native/module.f.js),
`nanvm/lib/src/l0/abi/native.rs`), take or answer numbers:
`numberRemainder`, `numberShiftRight`, `numberAnd`, `numberToString` and
`stringToNumber`. #4242 and #4281 already answer `%`, `>>` and `&` of small
integers in the IR. Every other case still calls Rust.

### Tasks

- [x] `%` of any two floats, exactly as JavaScript does. This needs a loop
  of its own; `a - trunc(a / b) * b` is not exact. Done as B3a: musl /
  fdlibm bit-at-a-time loop in [`runtime/number`](../runtime/number/module.f.js),
  linked through Any like the bigint rows (`holdsOf` / containers on).
- [ ] Wire number rows into `withHeap` / `checkedWithHeap` so
  `containers: false` also redirects `Native.numberRemainder` (and later
  siblings) instead of keeping the host. Same gap as the bigint rows;
  B3a does not clean up the temporary `withHeap` fork.
- [x] `>>` and `&` of any number, through ToInt32 in the IR. Done as B3b
  in [`runtime/number`](../runtime/number/module.f.js): trunc toward zero,
  rem modulo 2^32, arithmetic `>>` from unsigned `shr`.
- [x] `numberToString` of an integer, which is all the Collatz demo needs.
  Done as B3c: safe integers (`|n| ≤ 2^53`) in
  [`runtime/number`](../runtime/number/module.f.js); other floats keep
  Native until the float algorithm. It writes its digits with bigint's
  `dec_digits`, `dec_put`, `dec_string` and `digit_unit`; the rest of the
  sharing is B2d in [bigint-in-ir.md](./bigint-in-ir.md).
- [ ] `numberToString` of any float: the shortest digits that read back to
  the same float, as JavaScript prints them. This is the largest piece.
  Choose an algorithm first (for example Ryu or Grisu with a fallback).
- [ ] `stringToNumber`, as `Number(s)` reads it.
- [ ] Prove each row against the JavaScript host on edge cases (negative
  zero, NaN, infinities, subnormals, 2^53 and above), and remove its rows
  from the import budget.

`bigintToNumber` and `stringToBigInt` belong to the
[BigInt step](./bigint-in-ir.md).
