## The printed L0 interfaces, pinned once

**Priority:** P4
**Status:** open

### Problem

[`print`](../print/module.f.js) writes a module as its imports and then its
own constants and functions. A proof that pins a printed module therefore
pins every interface the module imports, in full, whatever the case is
about. [`print`'s proof](../print/proof.f.js) spells L0's `Any`, `String`,
`BigInt` and `Containers` interfaces line for line in `unknown`, in `loops`
and in `records`, and
[`from_fast`'s host proof](../from_fast/proof.mjs) spells them again in
`l1`, with `Functions` and `Native` after:

```js
// print: proof, unknown — and loops, and records; from_fast: proof.mjs, l1
"import Any from fjs:l0",
"    type any = undefined | null | boolean | number | string | bigint | array | object | function",
"        kind: kind, carrier: i64, dup: dup, drop: drop, copy: undefined | null | boolean, literal: string by String.make_string",
"    const undefined: any.only(undefined)",
…
"import Containers from fjs:l0",
"    type builder = builder",
"        carrier: i32",
"    fn length(c: any.only(array, object)) -> u(31)",
```

About forty lines, four times at `a9b9893`. None of the four cases is about
them: `loops` proves how a loop prints, `records` how a record does.

The interfaces are where the IR is growing — the
[no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md) adds and removes L0 functions step by
step, and [containers](./heap-containers.md) is changing `Containers` now.
Each such change edits the same lines in every expectation that happens to
print a module importing the interface, and a reviewer reads four identical
hunks to find the one line of the pull request that is about printing.

### Proposal

Two facts, proved apart:

- **How an interface prints** — once per interface, in `print`'s proof:
  `print({ imports: [any], functions: [], exports: [] })`
  against its text. This is the only place an L0 signature is spelled as
  printed text.
- **How a module's own part prints** — every other case compares the lines
  after the imports. `print` already builds the two halves separately
  (`showInterface` per import, then the rest); it exports the second as
  `printBody`, or the proofs' shared helper drops the prefix that
  `print({ imports: m.imports, functions: [], exports: [] })` gives.

A case then reads as what it proves, and a change to `Containers` edits one
expectation.

### Drawbacks

- A printed module in a proof is no longer the whole text a reader would
  see. The cases that want that — one small module, end to end — keep it;
  `addressing`, over `Memory` alone, is short enough to be that case.
- `printBody` is an export with one kind of consumer, proofs. The prefix
  form needs none.

### Tasks

- [ ] One case per L0 interface in `print`'s proof.
- [ ] `unknown`, `loops` and `records` in `print`'s proof and `l1` in
      `from_fast`'s compare the module's own part.

### Related

- [The facts the IR's stages share](./shared-stage-facts.md) — the same
  kind of fact on the code side: said once, in the module that owns it.
