## `dedup` is written inline where it is needed

**Priority:** P4
**Status:** open

### Problem

[`dedup`](../module.f.js) — the array without repeated items, each kept at its
first position — is exported, documented and proved, and at `dfa71fb0` only
`rtti/data` and `rtti/ts` use it outside proofs. The rest of the code that
needs it spells it out instead:

```js
// edag/rust's `distinct`; `unique` in compiler/demo_files and in
// emergent_testing/cov/manifest are the same line under another name
const distinct = values => values.filter((value, index) => values.indexOf(value) === index)
```

Three modules give that line a private name, `unique` twice and `distinct`
once, and about
ten more write it inside a larger expression — `ir/bridge-b1`'s `expected`,
`ir/from_fast/group`'s `closuresOf`, `ir/from_fast/link`, `ir/records`,
`js/ast/unique`, `js/ast/memo/cells`, `deps`, `compiler/demo.f.js` and the
B-tree playground among them. A reader meets `all.indexOf(f) === i` and has to
recognise the idiom each time; the name that says it exists, and two modules
out of some fifteen use it.

The inverse question, *are these all different?*, has the same two spellings
and no name at all: `names.every((n, i) => names.indexOf(n) === i)` in
`ebnf/token_symbol` and `js/ast/prepare/joins`, and
`dedup(xs).length === xs.length` in tens of proof assertions (`nanvm/member`,
`nanvm/methods`, `nanvm/demos/samples`, `ci/config`, `crypto/mental_poker`).

The two spellings are not quite one function. `indexOf` never finds `NaN`, so
the inline filter drops every `NaN` where `dedup` keeps every one. No site
above holds a `NaN` — they deduplicate names, functions, bindings and ranks —
so the difference is unobserved, which is the reason to have one definition
of it and not thirteen.

### Proposal

- The inline filters and the three private helpers become `dedup` from
  `fjs/types/array`.
- `fjs/types/array` gains the predicate, `isDistinct` say:
  `a => a.every((v, i) => a.indexOf(v) === i)`, or over `dedup`. The two
  inline `every` sites and the proofs' length comparison use it. In a proof,
  `assert(isDistinct(names))` also says what is being claimed, where
  `assertEq(dedup(names).length, names.length)` reports two numbers.

`dedup` is quadratic, as the inline form is; `cas/evo`'s JSDoc already
explains where that is not acceptable and why it does not use it. This issue
changes no cost: a site that needs better has
[`occurrences`](../module.f.js) or a keyed set.

Open, for the owner: the predicate's name (`isDistinct`, `allDistinct`,
`hasNoRepeats`), and whether it treats `NaN` as `dedup` does (no `NaN`
repeats another) — proposed, so the two agree.

### Tasks

- [ ] `isDistinct` in `fjs/types/array`, with its proof.
- [ ] Replace the private `unique`/`distinct` helpers and the inline filters
      with `dedup`.
- [ ] Replace the inline `every` sites and the proofs' length comparisons
      with the predicate.

### Related

- [161-shared-keyed-btree-collection](../../todo/161-shared-keyed-btree-collection.md)
  — the keyed collections a site would move to if its cost mattered.
