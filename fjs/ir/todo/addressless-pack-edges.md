## Addressless pack and mark edges

**Priority:** P3
**Status:** open — after A1–A5; no real pack hits these today

### Problem

The addressless coding stack (A1–A5) closed the range-`addressless` hole
with branded leaves and typed String / short-BigInt pack seals
([addressless.md](../../../doc/sasha-gil/ir/addressless.md)). Two checker
edges remain open: no current IR pack exercises them, but they are
actionable defects if someone writes a matching seal or marks an
`inline: 'always'` extractor.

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

Optional sugar (`short_bigint(s, m)`), Mag/Sign brands, and pack
`Any.any` hardening stay design notes under addressless.md Later — not
defects until someone needs them.

### Proposal

- Require the normalization magnitude `m` to be a **stable local or
  literal** (not an effectful `call` re-evaluated per chunk/`eq`), or
  otherwise refuse packs whose magnitude is not bound once.
- Refuse `inline: 'always'` on marked extractors (or preserve the mark
  through the inline copy), mirroring `slot`.

### Related

- [addressless.md — Later](../../../doc/sasha-gil/ir/addressless.md#later--open-questions)
- [`fjs/ir/check/module.f.js`](../check/module.f.js) — pack seals,
  `extractsCodeUnits`
- [closed-named.md](./closed-named.md) — general closed `named` (separate)
