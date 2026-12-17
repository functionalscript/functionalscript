## One text per admitted body

**Priority:** P3
**Status:** open

### Problem

The compiler admits two functions *whole*: a candidate whose syntax tree is
a canonical body's, up to renaming and layout, becomes one EDAG node —
`['refMap']` for the empty reference map, `['structEq']` for structural
equality. Each body is therefore needed in three roles: the **definition** a
module imports and a host runs, the **pattern** the parser compares
candidates against, and the **spelling** the JavaScript writer emits for the
node.

Neither body has one text serving the three, and the two bodies split the
roles differently.

**The reference map is written three times, by hand.**

- [`types/ref_map`](../../types/ref_map/module.f.js)'s `empty`, the
  definition, with its JSDoc.
- [`compiler/parser/ref_map`](../parser/ref_map/module.f.js)'s `source`, the
  pattern: the same function as a template string. At `8ff47f92` the two
  differ only by the JSDoc lines and the `export`.
- [`js/ast/serializer/intrinsic`](../../js/ast/serializer/intrinsic/module.f.js)'s
  `refMapParts`, the spelling: the function a third time, as a hand-built
  list of chunks — every local renamed to a path-derived symbol, every
  keyword and literal wrapped for the marked output.

**Structural equality is written twice, and generated once.**

- [`types/object/struct_eq`](../../types/object/struct_eq/module.f.js)'s
  `structEq`, the definition.
- [`struct_eq/source.f.js`](../../types/object/struct_eq/source.f.js)'s
  `structEqBody`, a template with a `core` switch. The parser's pattern is
  `structEqSource`, built from it; the writer's spelling is that same string
  wrapped in an arrow called at once (`structEqText`); and
  [`nanvm/update`](../../nanvm/update/module.f.js) generates
  `js/runtime/gen.struct_eq.f.js`, the body executors run, from the `core`
  variant.

So `structEq` already has the right idea — a source that the pattern, the
spelling and a generated definition are derived from — and stops one step
short: the authored `module.f.js` beside it is a hand copy of what the
template expands to. The reference map has none of it.

What holds the copies together is indirect. A reference-map definition that
drifts from the pattern stops being recognised and, as far as reading
`parser/module.f.js` shows, is then refused for its `WeakMap` by the root
compile check — a failure reported far from the edit that caused it. A
drifted writer spelling is caught only where a proof runs the written text.
For `structEq` it is worth establishing what a drifted `module.f.js` does:
its body uses nothing the language refuses, so it may simply compile as an
ordinary function and stay green.

Two smaller separations ride along:

- `compiler/parser/ref_map` is named for one body and owns the mechanism for
  all of them. `shape`, `definitionShape` and `limit` — a syntax tree
  without its names and layout — know nothing of reference maps;
  `isStructEq` lives there because the matcher does. `names` and `blocks`,
  which the parser uses to hold an admitted body to keyword and line rules,
  are tree walks of the same kind. The module's own header says "a further
  admitted body is one more source", and today that further body costs a new
  canonical-shape constant, a new predicate, a new branch in the parser and a
  new arm in the writer's `select`.
- The writer spells the two bodies by different mechanisms: `structEq` as
  its source verbatim, unmarked; `refMap` as chunks with symbolic names and
  marked words. Whichever is right, it is right for both.

### Proposal

A direction, not a finished design — each step is separately useful.

1. **The text lives beside the definition.** `types/ref_map/source.f.js`
   holds the reference map's text, as `types/object/struct_eq/source.f.js`
   holds equality's. `compiler/parser/ref_map` imports it rather than owning
   it, and its importers — the parser proofs, `compiler/value-output.proof.f.js`,
   `compiler/serializer/value/proof.mjs` — follow.
2. **The matcher is a module of its own, over a table.** Something like
   `compiler/parser/admitted/`: `shape` and the walks, and one table of
   admitted bodies — node tag, declared name, source — from which
   `canonicalShape`, `equalityShape`, `isRefMap` and `isStructEq` are one
   function applied to a row. The per-body conditions the parser adds
   (`WeakMap` unresolved, no keyword among the bound names) stay with the
   parser or become a column; that is the open question of this step.
3. **The writer derives its spelling from the same text.** Either both
   bodies are written verbatim from source, as `structEqText` is, or both
   are tokenised once and renamed and marked by the mechanism `refMapParts`
   applies by hand. The second keeps today's marked output for the
   reference map and gives `structEq` the same; the first is less code. In
   both, `refMapParts`' hand-built chunk list goes.
4. **The definition stops being a hand copy.** The pass that writes
   `js/runtime/gen.struct_eq.f.js` can write the typed definitions too — a
   `gen.`-named file per body that `module.f.js` re-exports under its
   types — so the JSDoc-annotated text is produced from the source the
   `core` switch already annotates. This is the step with a real cost: a
   generated file where an authored one stood, in two modules much of the
   tree imports. If the owner prefers the authored files, the alternative is
   to keep them and say, in each header, which source is the pattern and
   what catches a difference.

### Tasks

- [ ] establish what a drifted `types/object/struct_eq/module.f.js` does
      today — refused, recognised, or silently ordinary — and write the
      answer here
- [ ] `types/ref_map/source.f.js`; the parser and the proofs import it
- [ ] the matcher moves out of `parser/ref_map` and reads a table of bodies
- [ ] one spelling mechanism in `js/ast/serializer/intrinsic` for both bodies
- [ ] decide step 4: generated definitions, or authored ones with the check
      named

### Related

- [recognize instructions after statements](../parser/todo/statement-aware-intrinsics.md)
  — where pattern recognition sits in the pipeline; this issue is about how
  many times a pattern's text is written, and is independent of that level.
- [runtime](../../js/todo/runtime.md) — the built-in member functions
  defined once in FunctionalScript; [`js/runtime`](../../js/runtime/module.f.js)
  is what imports `gen.struct_eq.f.js`.
- [DESIGN.md §13](../../../doc/DESIGN.md#13-one-source-of-truth-optimize-by-substitution)
  — one source of truth.
- [quote through `stringLiteral`](../../ir/print/todo/quote-through-string-literal.md)
  — filed with this one.
