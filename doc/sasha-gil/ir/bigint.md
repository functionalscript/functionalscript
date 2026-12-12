# BigInt in the IR heap

Decided (2026-12-06; proposed 2026-12-05): step 6 of [no-rust.md](./no-rust.md#the-order).
Every bigint moves out of NaNVM's Rust heap: short ones into the box,
long ones into blocks of the IR heap, and the thirteen bigint rows of
`fjs:l1-native` into an IR module. The task list is
[bigint-in-ir.md](../../../fjs/ir/todo/bigint-in-ir.md). The owner was
away when this was written and asked for the recommended option of each
choice that is easy to change later, recorded here; each choice names it,
and every one can still change before its PR merges.

Sasha picked every choice as recommended (A) on 2026-12-06, and asked
that the rows move out of Any's module as a later cleanup (choice 6).

## Summary

| # | Choice | Recommended | Why |
| --- | --- | --- | --- |
| 1 | A short bigint's box | A: the README's `s…vvv1`, sign and 51-bit magnitude | the bits that the box already reserves, and `-x` flips one bit |
| 2 | When a bigint is short | A: always, where it fits; a long bigint never holds a value that fits | `same` and `===` compare bits for short ones, and a row's fast path is one test |
| 3 | A long bigint's block | A: kind nibble 10, type `0x50`; a header of count and sign, then the magnitude's limbs, lowest first, no top zero limb | NaNVM's own form (sign and magnitude words), so the crossing copies limbs |
| 4 | Limb width | A: 32 bits, with 64-bit products | WASM multiplies 64 bits at most, and the IR emits no 128-bit product |
| 5 | The size limit | A: NaNVM's, `2^14` words of 64 bits (`2^15` limbs) | the same programs fail the same way on both runtimes |
| 6 | Where the rows live | A: Any's IR module, linked by redirecting `Native.bigint*` | as containers' functions are, with no lowering change |
| 7 | Order of PRs | A: short bigints first, each row falling back to NaNVM's on a long operand or result | `bigSum` stays in the short range, so its budget shrinks to the crossing of its result in the first PR |

## Where things stand

- **Every bigint is NaNVM's.** A bigint literal is made by
  `Native.stringToBigInt` at start-up, and every row of
  [native/module.f.js](../../../fjs/ir/native/module.f.js) that takes or
  answers a bigint is an import of NaNVM's `.wasm`.
- **The box reserves short bigints.** Any's `kind` already answers 5 for
  a box whose bit 0 is set (runtime-in-ir.md's `kind` table), and the
  README's patterns give it `s111_1111_1111_…_vvv1`.
- **NaNVM's `.wasm` makes and reads bigints by words.** It exports
  `make_bigint(sign, ptr, len)` and `read_words`, which the NaNVM host
  already calls; the IR's `Units` interface has only `make_string`.
- **`bigSum` is the benchmark.** Its values stay below `2^29`, and it calls
  `bigintAdd`, `bigintMultiply`, `bigintSubtract`, `bigintLess`,
  `dup_ref` and `drop_ref` ([benchmark/proof.mjs](../../../fjs/ir/benchmark/proof.mjs)).

## 1. A short bigint's box

| Option | For | Against |
| --- | --- | --- |
| A. Sign and magnitude: bit 63 the sign, bits 1 to 51 the magnitude, bit 0 set, in the README's `s…vvv1` | negation flips bit 63 of a nonzero one, and leaves zero as it is, so zero stays positive; the sign and the magnitude are what NaNVM's `make_bigint` takes | adding two of opposite signs compares magnitudes first |
| B. One signed field, `i(52)`, of bit 63 and bits 1 to 51: [nan-box-in-ir.md](./nan-box-in-ir.md)'s draft reading of the same pattern | addition is one `add` and a range check; the range reaches `-2^51` | a crossing converts to sign and magnitude |

The README reserves the pattern and says no more. Under A the range is
`-(2^51 - 1)` to `2^51 - 1`, zero is positive, and `-2^51n` is long; A
supersedes nan-box-in-ir.md's `i(52)` field, which that note marks as a
draft's reading.

## 2. When a bigint is short

| Option | For | Against |
| --- | --- | --- |
| A. Canonical: a value that fits is always short, and a block never holds one | `===` of two short ones is `==` of their bits, and a short and a long one are never equal; every row's fast path tests two bits | every long result is checked and shortened where it fits |
| B. Either form | no shortening | `===` and `same` compare values; a long `0n` could appear |

## 3. A long bigint's block

| Option | For | Against |
| --- | --- | --- |
| A. Type `0x50`, box `0x7FFA_0000_0000_0002 \| t` (nibble 10), where `t` is the token that `Heap.alloc` answers, which carries the generation tag in a debug build, and every read of the block goes through `Heap.check`, as a long string's and a container's do ([h4.md](./h4.md)), so a stale box traps; the first word holds the limb count (low 32 bits) and the sign (high), then the magnitude's limbs, lowest first, normalized, and where the count is odd the upper half of the last 64-bit word is written 0 | NaNVM's own form, so a crossing is a copy of whole words, which `make_bigint` reads, with no stale half word from a reused block; the recount needs no field, since a bigint holds no reference | a subtraction of magnitudes needs a comparison first |
| B. Two's complement limbs | addition without a sign case | a crossing converts, and `-x` rewrites every limb |

## 4. Limb width

| Option | For | Against |
| --- | --- | --- |
| A. 32-bit limbs, each product a 64-bit `mul` | every operation is a WASM instruction; two limbs make one NaNVM word | twice the loop rounds of 64-bit limbs |
| B. 64-bit limbs | half the rounds, and NaNVM's word | a product needs 128 bits, which the IR's emitter does not make |

## 5. The size limit

| Option | For | Against |
| --- | --- | --- |
| A. NaNVM's, on the rows that NaNVM bounds: a result of `+`, `-`, `*`, `<<`, `>>` by a negative amount (a left shift) or `&` (two negative operands may carry into one more word) of more than `2^14` 64-bit words throws NaNVM's `RangeError`; an operand that the host hands in is taken at any size, as NaNVM's `make_bigint` takes it, and a row that NaNVM does not bound, `===`, `<` or `-x`, answers at any size | one behaviour on both runtimes; the proofs that test the limit keep passing | the limit is NaNVM's choice, not JavaScript's |
| B. The heap's limit only | no artificial limit | a row that NaNVM refuses would succeed in the IR, so the two hosts differ |

## 6. Where the rows live

| Option | For | Against |
| --- | --- | --- |
| A. Rows written in `fjs/ir/runtime/bigint` and defined by Any's module that holds containers, beside them, under their `Native` names; `linkAny` redirects each `Native.*` call that Any exports | no lowering change; a row reaches NaNVM's only through its own fallback; Any's module already holds the hooks that nibble 10 will need | Any's module grows |
| B. The lowering calls a new `BigInts` interface | the lowering says what it calls | every lowering of a bigint operator changes |

## 7. Order of PRs

1. **This note.**
2. **Short bigints**: the box; `bigintAdd`, `bigintSubtract`,
   `bigintMultiply`, `bigintNegate`, `bigintEquals`, `bigintLess` and
   `bigintToNumber` on two short operands, each falling back to NaNVM's
   row (with a short operand made into a NaNVM bigint by a new L0
   interface, `Words.make_bigint`) where an operand or the result is
   long, and NaNVM's result of one word read back short where it fits,
   through NaNVM's `bigintToNumber`, which is exact in the short range
   (NaNVM's `read_words` writes only into a region that its host
   reserved, not into the IR heap); the crossing of a short bigint into NaNVM; and the
   counting host, which makes a bigint that fits short where it enters,
   as it makes a short string. NaNVM's `.wasm` knows no short bigint, so
   a program's short result stayed a NaNVM one until the B2a never-cross
   policy: short results remain IR-only on the `linkCrossing` **export**
   path (counting host and the NaNVM JS host's `read` already read the
   box; import arguments and `cross.code.*` results still cross), so
   `bigSum` calls nothing.
   Literals stay NaNVM's, made by `stringToBigInt` at start-up, until
   PR 5; a row reads one back short. Until PR 3, L0's `BigInt.length` of
   a short bigint crosses it into NaNVM first, as every import that takes
   a bigint does.
3. **Long bigints**: the block, the recount's type, add, subtract,
   negate and multiply, comparisons, `BigInt.length` of either form in
   the IR (0 or 1 word for a short one, the limb count halved and rounded
   up for a long one), and the crossing as a copy of limbs.
4. **Divide, remainder, shift and `and`.**
5. **Conversions**: `bigintToNumber` of a long bigint (a short one's is
   PR 2's), rounded to the nearest number as JavaScript rounds it, and
   `bigintToString` and `stringToBigInt`, sharing digit loops with the
   number rows (#4317) where they land second.

The import-budget proof runs at each PR.

## Open questions

1. **`bigintLess` of mixed kinds.** L1 calls it with a number or a string
   operand. The first PR answers two short bigints in the IR and leaves
   every other pair to NaNVM's row; a string operand needs
   `stringToBigInt` in the IR first.

## Sources

- [no-rust.md](./no-rust.md), the roadmap
- [doc/sergey-shandar/nanvm/README.md](../../sergey-shandar/nanvm/README.md), the box's patterns
- [runtime-in-ir.md](./runtime-in-ir.md), the `kind` table
- [long-strings.md](./long-strings.md), the kind nibbles and the crossing
- NaNVM's `MAX_WORDS` (`nanvm/lib/src/l0/abi/native/test.rs`)
