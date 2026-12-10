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
integers in the IR. The default runtime now covers the arithmetic rows. See the tasks below for conversions.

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
- [x] B3c keeps the fast path for integral magnitudes through 2^53,
  including both signs of zero. Number and bigint use the same decimal digit helpers.
- [x] B3d formats all other binary64 values on the default path.
  [Ryū](https://github.com/ulfjack/ryu) supplies the midpoint interval
  and decimal digit removal rules. This implementation uses exact decimal
  scaling in a bounded scratch buffer in place of the reference cached
  multipliers. It trades extra arithmetic for a shared exact midpoint
  operation with parsing. Normal powers of two above the smallest normal
  have a closer lower neighbor. Even significands own midpoint ties.
  Round to the nearest admissible shortest decimal, breaking ties to
  even, then use ECMAScript notation. NaN and infinities are fixed text.
  The [host proof](../runtime/number/proof.mjs) rejects Native formatting.
- [x] Parse the full numeric string grammar in IR. Keep the B3e fast
  path for small decimal integers. Decimal fractions and exponents use
  exact comparisons with binary64 midpoints. Radix integers use a guard
  bit and a sticky bit. Both paths round halfway cases to even. The host
  proof checks signed zero, subnormals, overflow and malformed input
  with Native parsing disabled.
- [x] Host proofs for all five rows, including edge cases (negative zero,
  NaN, infinities, subnormals, 2^53 and above). The conversion proofs
  refuse Native formatting and parsing (#4413, #4416).
- [ ] Verify the combined revision and account for residual number-row
  imports, distinguishing observed calls from declared imports.

`bigintToNumber` and `stringToBigInt` belong to the
[BigInt step](./bigint-in-ir.md).

### Later / open questions

- Wire number rows into `withHeap` / `checkedWithHeap` (task above);
  B3e does not clean that up.
- Measure formatter cost before introducing cached wide products.
