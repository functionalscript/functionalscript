## Addressless pack and mark edges

**Priority:** P3
**Status:** open — after A1–A5; no real pack hits these today

### Problem

The addressless coding stack (A1–A5) closed the range-`addressless` hole
with branded leaves and typed String / short-BigInt pack seals
([addressless.md](../../../doc/sasha-gil/ir/addressless.md)). Three
checker edges remain open: no current IR pack or module exercises them,
but they are actionable if someone writes a matching seal, marks an
`inline: 'always'` extractor, or defines a colliding counted type.

1. **Effectful normalization magnitude.** Short-BigInt pack acceptance
   matches `shortOf`'s normalizing `if_` AST and ties sign's `eq(m, 0)`
   to packed magnitude chunks. If `m` is an effectful `call` re-evaluated
   per chunk / `eq`, a Memory-backed import could return 0 for each
   `chunk(m,…)` and 1 for `eq(m, 0)`, sealing negative zero while the AST
   still matches. Today's `shortOf` always `let_`-binds first; no IR pack
   does this (Codex on #4363).
2. **`extractsCodeUnits` + `inline: 'always'`.** Inlining copies a
   dynamic `code_unit_of` into an unmarked caller and drops the
   mark-bearing callee, so owned-stage `check` refuses a valid marked
   extractor. Same trust boundary as `slot` (which already refuses
   `inline: 'always'`). No extractor is hinted `always` today (Codex P2
   on #4362).
3. **Custom counted type with sole variant named `string` / `bigint`.**
   Pack type-scoping (`onlyVariant`) checks only that variant name, not
   that `target` is `Any.any`. A module-defined counted type whose only
   variant reuses those names could seal String / short-BigInt packs
   even when its hooks treat the bits as an owner encoding. No such type
   exists in the tree (Codex on #4363 / #4379).

Optional sugar (`short_bigint(s, m)`) and Mag/Sign brands stay design
notes under addressless.md Later — not defects until someone needs them.

### Proposal

- Require the normalization magnitude `m` to be a **stable local or
  literal** (not an effectful `call` re-evaluated per chunk/`eq`), or
  otherwise refuse packs whose magnitude is not bound once.
- Refuse `inline: 'always'` on marked extractors (or preserve the mark
  through the inline copy), mirroring `slot`.
- Harden pack acceptance to require `Any.any` (+ the `string` /
  `bigint` variant), not only a matching sole variant name.

### Independent-module regression cases

For the variant-name collision, add a rejection proof using a distinct
counted type with a sole `string` or `bigint` variant and retain acceptance
of the existing Any packs. Keep this fix independent of the broader
[abstract value construction](./abstract-value-construction.md) work.
The other two edges also need focused rejection or preservation proofs.

### Related

- [addressless.md — Later](../../../doc/sasha-gil/ir/addressless.md#later--open-questions)
- [`fjs/ir/check/module.f.js`](../check/module.f.js) — pack seals,
  `extractsCodeUnits`, `onlyVariant`
- [closed-named.md](./closed-named.md) — general closed `named` (separate)
