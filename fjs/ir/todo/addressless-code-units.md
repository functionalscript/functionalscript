## Seal bits that cannot reconstitute an address

**Priority:** P3
**Status:** wip — design note open; coding slices after D0

### Problem

A counted type that a module defines may be sealed from "bits that hold no
address": literals and integers of at most 16 bits, joined by `or` and
`shl`
([`fjs/ir/README.md`](../README.md),
[defined-hooks.md](../../../doc/sasha-gil/ir/defined-hooks.md)). The
checker's `addressless` predicate trusts that shape by **range**, not by
provenance: any `int` whose high bound is at most `0xFFFF` counts, whatever
produced it.

String's `firstUnit` takes a 16-bit piece from an `unseal`'s bits of a
short box
([`runtime/string/heap.f.js`](../runtime/string/heap.f.js)). Those pieces
pass `addressless`, and so would the same slices of a long string's box
put back together with `or`/`shl`. A forged second owner of a counted
value then type-checks; the debug arena traps the second `drop` or
`free`, which is a runtime net, not a checker guarantee.

Concrete case the checker accepts today
([`check/proof.f.js`](../check/proof.f.js)):

```text
seal(cell, or(box, shl(and(shr(b, 8), 0xFFFF), 8)))   // b: u(64)
seal(cell, and(b, 0xFFFF))
```

On `b = unseal(v)` for a live long IR string (`IR_STRING | p`), four such
slices reassembled with `or`/`shl` yield a second owner of `p`. Full
write-up: [addressless.md](../../../doc/sasha-gil/ir/addressless.md) §1.

The owner lock (2026-11-28): **do not keep** this 16-bit code-unit trust
hole. Plan a dedicated IR spelling so `firstUnit` (and the like) cannot
participate in address reconstitution. Sequence **after** H3 measure
(done); **before** checker-refinement coding
([comparison-refinement.md](../../../doc/sasha-gil/ir/comparison-refinement.md));
does not block the H3 measure path and is not a NaNVM-call removal
([no-rust.md](../../../doc/sasha-gil/ir/no-rust.md) remaining order **1**).

### Proposal

Closing the hole needs **both** provenance and a constrained final
layout. Design note:
[addressless.md](../../../doc/sasha-gil/ir/addressless.md).

1. **Closed brand `CodeUnit`** — with trusted dynamic intro
   `code_unit_of(e)` legal only as a literal ctor or inside a
   **marked String extractor** (not via open `as` or result-type
   alone). Same for `Unit7` / `Id6`. See
   [addressless.md](../../../doc/sasha-gil/ir/addressless.md#trusted-dynamic-introduction).
2. **Seal only typed packs** — address-free pack seals are type-scoped:
   - **String** short-box pack: branded leaves only (`CodeUnit` /
     `Unit7` / `Id6`).
   - **BigInt** short pack: `SHORT_BIGINT` tag + `shortOf` /
     `short_bigint(s, m)` with **normalized sign** (`sign = 0` when
     `m = 0`); magnitude leaves are slices of that `m` (unbranded;
     not arbitrary width-fitting ints); unrestricted sign leaf
     refused (negative zero vs bit-equality).
   Free recursive `or`/`shl` is **not** address-free. Any other counted
   `T` needs a layout/disjointness proof (out of this stack).
3. **Keep the debug trap** until the checker rule lands; then keep it as
   defense in depth, not as the only line.

Do **not** over-invest in cleaning mixed short / IR / NaNVM string
surfaces or `withHeap` in this stack — temporary forks until no-rust
step 7.

### Tasks

- [x] Design note: spelling, pack constructors, what replaces recursive
      `addressless`, threat example, migration, coding slices, refinement
      interaction ([addressless.md](../../../doc/sasha-gil/ir/addressless.md))
- [x] **A1** Closed brands + `code_unit_of` / extractor mark; refuse
      open `as(Brand, e)` and unmarked `code_unit_of`; checker-local
      brands (no `named` / type-system.md carve-out); proofs
- [x] **A2** Checker: String pack (branded leaves) + short-BigInt pack
      (tag + normalized sign; magnitude leaves = slices of that `mm`);
      refuse free reconstitution, cross-type packs, and negative-zero
      packs; flip `addressless` proofs; normalized `shortOf` accepts.
      **Order:** A2 before A3 with digit helper (`digit_unit`) + temporary
      `pack_s1` / `pack_s2` marked pack helpers in `heap.f.js` (not a
      range-trusted adapter); A3 still marks real extractors and retires
      the pack helpers
- [ ] **A3** Mark **IR** extractors (`unit`, `short_unit`, `unit_*`);
      `code_unit_of` on every arm (short mask, `load16`, L0
      `String.unit`, `fromId6`); exports answer `CodeUnit`; retire A2's
      temporary `pack_s1` / `pack_s2` once concat/substring call marked
      extractors
- [ ] **A4** `heap.f.js`: lift inlined `firstUnit` / `unitFrom` to
      calls of marked IR extractors; short concat–substring arms use
      brand + String pack; do not mark `concat`/`substring`; H3 proofs
      stay green
- [ ] **A5** Docs pass (README / defined-hooks); delete this todo when
      the last coding slice lands

### Later / open questions

Parked for coding slices (A1–A4) or a follow-on — not further design-PR
churn. Raised across Codex rounds on the design PR; soundness items above
are already in the note.

- Exact surface of the extractor mark: **A1 chose a boolean
  `extractsCodeUnits` mark on the IR function** (like `slot`), not a
  module-level name list and not hard-coded String names.
- Whether A2 recognizes `shortOf`'s AST including the sign-normalization
  `if_`, or migrates call sites to a `short_bigint(s, m)` sugar that
  always expands with normalization. **A2 recognizes the `if_` in the
  seal operand** (`shortOf` keeps it inline, not behind a `let`); no
  `short_bigint` sugar yet. Sign's `eq(m, 0)` is tied to the packed
  magnitude chunks (`chunk(m, …)` or literal congruence) and `m` must
  fit `SHORT_MOST`, so a forged condition or a past-51-bit magnitude
  cannot emit negative zero (Codex on #4363). `shortOf` masks with
  `SHORT_MOST` so the bound local types within that width.
- Require the normalization magnitude `m` to be a **stable local or
  literal** (not an effectful `call` re-evaluated per chunk/`eq`): a
  Memory-backed import could return 0 for each `chunk(m,…)` and 1 for
  `eq(m, 0)`, sealing negative zero while the AST still matches.
  Today's `shortOf` always `let_`-binds first; no IR pack does this.
  Parked from Codex on #4363 after the SHORT_MOST bound — edge case,
  not a second-round push.
- Pack type-scoping checks only the sole held variant name (`string` /
  `bigint`), not that `target` is `Any.any`. A custom counted type whose
  only variant is also named `string`/`bigint` could seal these packs
  even though its hooks may treat the bits as an owner encoding. No such
  type exists in the tree; require `Any.any` (+ variant) if we harden.
  Parked from Codex on #4363 — edge case, not a second-round push.
- Optional Mag/Sign brands for short-BigInt magnitude chunks (not needed
  for address-freedom once the `SHORT_BIGINT` tag + normalized sign tied
  to `chunk(mm, …)` leaves are required).
- Whether closed `named` lands in A1 or checker-local brands ship first:
  **A1 shipped checker-local `['brand', name]`** (no type-system.md
  carve-out); generalize to closed `named` later.
- How far `code_unit_of` may see through `let_` bindings inside a marked
  extractor: **A1 does not see through `let_` for the literal-ctor path**
  (argument term must itself be a `lit`); inside a marked extractor any
  subtype of the width is accepted regardless of shape.
- A3 brand boundary vs L0 `String.unit` ABI (`u(16)` today;
  `linkString` redirects without conversion): keep a public `u(16)`
  wrapper / migrate callers, or insert an explicit `as(u(16), …)` at
  the link edge — coding-slice choice; design forbids implicit brand
  erasure.
- `runtime/bigint` `short_string` / `digitUnit` String packs: **A2 added
  marked `digit_unit` and brands short_string leaves**; Memory `dec_put`
  still stores plain digit ints.
- `extractsCodeUnits` + `inline: 'always'`: inlining copies a dynamic
  `code_unit_of` into an unmarked caller and drops the mark-bearing
  callee, so owned-stage `check` refuses. Same trust boundary as slot
  (`check` already refuses `inline always` on slot). Refuse
  `inline: 'always'` on marked extractors (or preserve the mark through
  the copy). No A1 extractor is hinted `always` today; raised as Codex
  P2 on #4362 after the mark/`as` pass fixes.

### Related

- [addressless.md](../../../doc/sasha-gil/ir/addressless.md) — design note
- [`fjs/ir/check/module.f.js`](../check/module.f.js) — `addressless`,
  `unitMost`
- [`fjs/ir/check/proof.f.js`](../check/proof.f.js) — `addressless` cases,
  including `and(shr(b, …), 0xFFFF)` accepted today
- [`runtime/string/heap.f.js`](../runtime/string/heap.f.js) — `firstUnit`
- [`runtime/string/ir.f.js`](../runtime/string/ir.f.js) — `unitOf` /
  `shortUnits`
- [defined-hooks.md](../../../doc/sasha-gil/ir/defined-hooks.md) —
  documents the trust
- [comparison-refinement.md](../../../doc/sasha-gil/ir/comparison-refinement.md)
  — follow-on after this stack (range must not re-open the hole)
- [no-rust.md](../../../doc/sasha-gil/ir/no-rust.md) — remaining order **1**
- [heap.md](./heap.md) — H3 measure remains the string-path gate; this
  issue does not block H3c–H3e
