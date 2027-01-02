## The C compilers of the host and their required flags, stated once

**Priority:** P4
**Status:** open

### Problem

[`compilers.mjs`](../compilers.mjs) opens with "what the host proofs ask of
the C compilers that they build with", and holds one answer, `warnings`.
The other answers are written in each proof that needs them.

**Which compilers there are.** Four proofs each find the compilers of the
machine, in two spellings. [`c/proof.mjs`](../proof.mjs) and
[`c/host/proof.mjs`](../host/proof.mjs):

```js
// compilers
const compilers = process.platform === 'win32' ? [] : ['clang', 'gcc'].filter(cc => spawnSync(cc, ['--version']).status === 0)
```

[`build/proof.mjs`](../../build/proof.mjs) and
[`build/run/proof.mjs`](../../build/run/proof.mjs):

```js
// has, compilers
const has = name => spawnSync(name, ['--version']).status === 0
const compilers = process.platform === 'win32' || !has('make') ? [] : ['gcc', 'clang'].filter(has)
```

The second pair differs in two ways. It asks for `make`, which is a real
difference: those proofs run the written `Makefile`. It lists `gcc`
first, which nothing explains: whether the order matters to a proof that
runs every compiler of the list is not written in either place, so a
reader cannot tell a choice from an accident. A fifth reader of
`--version` is [`build.mjs`](../host/build.mjs)'s `isClang`, which
answers the question `warnings` answers with `cc === 'clang'`: the two
disagree for a compiler named `clang-18` or for a `cc` that is clang.

**What every compile takes.** The C that the emitter writes is compiled
with `-std=gnu11` and with `-ffp-contract=off`, and the second is not a
preference: the header the emitter writes says "Compile with
-ffp-contract=off, so that a float operator rounds as WASM's does". The
pair is spelled in four places that must agree:

- the rule of the `Makefile` that
  [`host/makefile`](../host/makefile/module.f.js) writes;
- `build` in [`build.mjs`](../host/build.mjs);
- the compile of one translation unit in [`c/proof.mjs`](../proof.mjs);
- the compile of the host's program in
  [`c/host/proof.mjs`](../host/proof.mjs).

A proof that compiles without `-ffp-contract=off` compares against a
program that the shipped build never makes, and nothing would say so:
the proofs pass on every float whose rounding the contraction leaves
alone.

### Proposal

`compilers.mjs` becomes what its first line says it is:

- `compilers`, the list that the four proofs compute, in one order, with
  the platform rule written once, and `hasMake` beside it for the two
  proofs that run the `Makefile`;
- `isClang`, moved from `build.mjs`, and `warnings` defined over it, so
  that one question has one answer.

The required flags are data, not an effect, so they belong in
FunctionalScript: [`host/makefile`](../host/makefile/module.f.js) already
spells them in an `.f.js`, and exports them as a list that its own rule
joins and that `build.mjs` and the two proofs spread into their
arguments.

### Tasks

- [ ] Export the required flags from `host/makefile` (or a sibling module
      that it imports), and have the `Makefile` rule, `build.mjs` and
      both proofs read them.
- [ ] Move `compilers`, `hasMake` and `isClang` into `compilers.mjs`;
      the four proofs and `build.mjs` import them. Say in its doc comment
      whether the order of the list matters.
- [ ] `warnings` over `isClang`, or a note of why the name alone is
      asked.

### Related

- [The checked chains and a compiled module](../../wasm/todo/compiled-module-once.md) —
  the same proofs' other shared preamble.
- [Host proofs for effects only](../../../../todo/host-proofs-for-effects-only.md) —
  these proofs run a compiler, which is an effect, and stay `.mjs`.
