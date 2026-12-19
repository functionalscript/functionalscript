## A byte reader: bytes in, tree or `null` out

**Priority:** P4
**Status:** open

### Problem

[`byteParser`](../module.f.js) returns an `ll1` `Parser`: it takes symbols and
answers a `MatchResult`, a tree with the index it ended at or the index it
failed at. Almost no consumer wants that shape. Every reader under `fjs/git`
that is built on a byte grammar — `tryRead` in `git/tree`, `git/ident` and
`git/header`, and the loose, symbolic and packed readers of `git/ref` — writes
the same three steps around it:

```js
// git/ident's `tryRead`; the others differ only in the names
const r = parse(symbols(value))
if (r[0] === 'error') { return null }
const [[n, , e, , , t, , [sign, z]]] = r[1]
```

The input is lifted with `symbols`, the failure index is dropped for `null`,
and the end index is dropped by destructuring, since each of these rules
closes with `eof` and the end can only be the length. Three concerns of the
alphabet — how bytes become its input, that a refusal is `null`, that a closed
rule has no end worth reading — are restated by each reader, about seven times
at `dfa71fb0`, and each reader imports `symbols` only to hand it straight
back to the parser the same module gave it.

The outer `[[…]]` of every destructuring is the same noise: one level for the
`[ast, end]` pair, which a reader that returned the tree would not have.

### Proposal

`fjs/ebnf/byte` exports the reader next to the parser, written over it:

```js
/** @type {(rule, set?) => (input: List<number>) => Nullable<Ast<…>>} */
export const byteReader = (rule, set) => {
    const parse = byteParser(rule, set)
    return input => {
        const r = parse(symbols(input))
        return r[0] === 'error' ? null : r[1][0]
    }
}
```

The git readers become `const node = read(value); if (node === null) { return
null }` followed by a one-level destructuring, and stop importing `symbols`.
`byteParser` stays for the consumer that reads the end — `git/object`'s
envelope rule has no `eof` and resumes at `end` — and for a token layer that
passes `start`.

Open, for the owner:

- **The name.** `byteReader` here; `tryByteParser` and `byteParse` are the
  alternatives. `Reader` matches what the consumers call themselves
  (`tryRead`).
- **Whether the reader requires a closed rule.** It could refuse, before any
  input, a rule that does not end in `eof`, so that dropping the end index is
  sound by construction, not by each author remembering it. That is a check
  over the rule's data and may not be worth its weight; without it the JSDoc
  says the end is dropped.
- **Whether `symbols` then stays exported.** After the migration its
  importers are whatever is left outside `fjs/git`; if none, it becomes
  private.

### Tasks

- [ ] `byteReader` in `fjs/ebnf/byte`, with its proof and a README line.
- [ ] Move the `fjs/git` readers that drop the end index to it.
- [ ] Drop the `symbols` export if nothing imports it afterwards.

### Related

- [layered-parser](../../todo/layered-parser.md) — the layers a byte grammar
  is the lowest of; a reader is the shape a layer's consumer holds.
- [positional-headers](../../../git/todo/positional-headers.md) — works on
  what the git readers do with the tree, not on how they obtain it.
