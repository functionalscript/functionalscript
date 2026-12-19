## One rule for what a fixture file is

**Priority:** P5
**Status:** open

### Problem

Which directory entries are `nanvm-harness` fixtures is decided twice.
[`corpus`](../corpus/module.f.js) keeps the names that end in its private
`extension`, `'.mjs'`; [`harness`](../harness/module.f.js) declares the same
private constant again, filters the listing with it in `fixtures`, and cuts it
off in `rustName`. The directory itself is already said once:
`harness`'s `fixturesDirectory` is `corpus`'s, re-exported. The extension that
goes with it is not, so the two modules agree on which files are fixtures only
because two literals happen to match.

The compiler's own rule for authored modules is `.f.js`, and the fixtures are
`.mjs` on purpose; if that ever changes, or a second extension is admitted,
one of the two filters is the one that gets forgotten, and the result is a
fixture that is compiled and never compared, or compared and never compiled.

### Proposal

`corpus` owns the rule beside the directory and exports it — a predicate
`isFixture(name)`, and the stem a name has without its extension. `corpus`'s
own `corpus` and `harness`'s `fixtures` filter with the predicate, and
`rustName` is the stem with `-` as `_`. `harness` drops its `extension`.

### Tasks

- [ ] Export the predicate and the stem from `fjs/nanvm/corpus`; use them in
      `corpus` and in `harness`'s `fixtures` and `rustName`.

### Related

- [corpus-improvements](./corpus-improvements.md) — what the corpus holds;
  this is about how its files are recognised.
