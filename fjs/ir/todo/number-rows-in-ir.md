# Number rows in the IR

**Priority:** P2
**Status:** open — every task is done (2026-12-17); only the later question below remains

Step 5 of [the no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md#the-order).
It is independent of steps 2 to 4.

### Problem

These `fjs:l1-native` rows, which NaNVM's Rust answered
([native/module.f.js](../native/module.f.js);
`nanvm/lib/src/l0/abi/native.rs` is retired in S7), take or answer numbers:
`numberRemainder`, `numberShiftRight`, `numberAnd`, `numberToString` and
`stringToNumber`. #4242 and #4281 already answer `%`, `>>` and `&` of small
integers in the IR. The default runtime now covers the arithmetic rows. See the tasks below for conversions.

### Tasks

- [x] `%` of any two floats, exactly as JavaScript does. This needs a loop
  of its own; `a - trunc(a / b) * b` is not exact. Done as B3a: musl /
  fdlibm bit-at-a-time loop in [`runtime/number`](../runtime/number/module.f.js),
  linked through Any like the bigint rows (`holdsOf` / containers on).
- [x] ~~Wire number rows into `withHeap` / `checkedWithHeap`~~: not
  needed. `containers: false` went in S2 step 1, and since S2 step 3 no
  program links the strings-only Any, so every program's Any redirects
  the number rows.
- [x] `>>` and `&` of any number, through ToInt32 in the IR. Done as B3b
  in [`runtime/number`](../runtime/number/module.f.js): trunc toward zero,
  rem modulo 2^32, arithmetic `>>` from unsigned `shr`.
- [x] B3c keeps the fast path for integral magnitudes through 2^53,
  including both signs of zero. Number and bigint use the same decimal digit helpers.
- [x] B3d formats all other binary64 values on the default path.
  [Ryū](https://github.com/ulfjack/ryu) supplies the midpoint interval
  and decimal digit removal rules. The ends are scaled by a power of ten in
  128 bits; where its error hides an end, this implementation uses exact decimal
  scaling in a bounded scratch buffer in place of the reference cached
  multipliers. It trades extra arithmetic for a exact decimal
  scaling shared with parsing. Normal powers of two above the smallest normal
  have a closer lower neighbor. Even significands own midpoint ties.
  Round to the nearest admissible shortest decimal, breaking ties to
  even, then use ECMAScript notation. NaN and infinities are fixed text.
  The [host proof](../runtime/number/proof.mjs) rejects Native formatting.
- [x] Parse the full numeric string grammar in IR. Keep the B3e fast
  path for small decimal integers. Decimal fractions and exponents scale
  their first 19 digits by a 64-bit power of ten with a known error, and
  where that leaves two candidates, one exact comparison with their
  binary64 midpoint decides. Radix integers use a guard
  bit and a sticky bit. Both paths round halfway cases to even. The host
  proof checks signed zero, subnormals, overflow and malformed input
  with Native parsing disabled.
- [x] Host proofs for all five rows, including edge cases (negative zero,
  NaN, infinities, subnormals, 2^53 and above). The conversion proofs
  refuse Native formatting and parsing (#4413, #4416).
- [x] Verify the combined revision and account for residual number-row
  imports, distinguishing observed calls from declared imports. On `main`
  at `e11a4368` (2026-12-17) a benchmark program declares only `fjs:host`
  imports and calls none of the number rows (the `imports` and `budget`
  entries of [the benchmark proof](../benchmark/proof.mjs)); the loader
  offers no `fjs:l1-native` row.

`bigintToNumber` and `stringToBigInt` belong to the
[BigInt step](./bigint-in-ir.md).

### Later / open questions

None: the formatter takes the parser's powers of ten, in 128 bits.
