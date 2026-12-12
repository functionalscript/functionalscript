## One seeded sequence for the proofs that draw from one

**Priority:** P4
**Status:** open

### Problem

A proof that wants many cases it did not write by hand draws them from a
fixed pseudo-random sequence, and each such proof spells its own generator.
At `a9b9893` there were five algorithms in about ten places:

- **Mulberry32** — `rng` in
  [`fjs/ir/from_fast/random`](../../ir/from_fast/random/module.mjs), with
  `pick` and `below` over it.
- **xorshift32** — `words`, the same closure with the same comment, in
  [`fjs/ir/runtime/string`'s `heap.proof.mjs`](../../ir/runtime/string/heap.proof.mjs)
  and in [`fjs/ir/l0/host/nanvm`'s `nanvm.test.mjs`](../../ir/l0/host/nanvm/nanvm.test.mjs).
- **A linear congruential step** with the Numerical Recipes constants —
  `random`, verbatim, in [`fjs/ir/runtime/heap`'s `proof.mjs`](../../ir/runtime/heap/proof.mjs)
  and its [`paged.proof.mjs`](../../ir/runtime/heap/paged.proof.mjs), while
  the directory's [`testlib.mjs`](../../ir/runtime/heap/testlib.mjs) is
  shared by both.
- **A linear congruential step** with the C library's constants — `step`
  in [`ref_map`'s proof](../ref_map/proof.f.js) and `next` in
  [`fjs/zlib`'s `testlib.f.js`](../../zlib/testlib.f.js).
- **Park–Miller** — `next` in
  [`fjs/edag/to_fast/join`'s `differential.proof.f.js`](../../edag/to_fast/join/differential.proof.f.js).
  The [sort demo](../../nanvm/demos/sort/README.md) has it too, as part of
  the program it measures; that one is the demo's subject and stays.

What each proof needs is the same and is none of these: *the next value
below a bound, and the state after it*. Everything else is spelled per
site, and differently:

```js
// ref_map: proof
seed = step(seed)
const key = keys[Number(seed % keys.length)]
// zlib: testlib, noiseStep
return [following >> 16 & 0xff, following]
// ir/runtime/heap: proof.mjs, random
s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0
return s % bound
```

Three of these take the low bits of a linear congruential state modulo a
small bound, which is the part of such a generator that repeats soonest;
`noiseStep` shifts for that reason and the others do not. Whether a
sequence is good enough for the proof that uses it is a question nobody
should have to answer per proof.

Half of them are closures that mutate a captured `let`, which is why they
sit in `.mjs`: the generator is one of the things that keeps a proof on
the host side of
[host proofs for effects only](../../../todo/host-proofs-for-effects-only.md),
where a counter a closure mutates is named as no effect.

[The random programs' generators](../../ir/from_fast/random/todo/generators-in-fjs.md)
already proposes a pure Mulberry32 for its own directory, and expects a
use outside it "the day a second seeded proof is written". That day was
before the issue: this file is the other sites.

### Proposal

`fjs/types/random` (the name the issue above reserves) holds one
generator as a pure step and the few readings every site wants:

```ts
type Seed = number
type Draw<T> = readonly [T, Seed]

next: (seed: Seed) => Draw<number>            // a 32-bit word
below: (bound: number) => (seed: Seed) => Draw<number>
pick: <T>(items: readonly T[]) => (seed: Seed) => Draw<T>
```

`Draw` is the shape `stateScan` in [`fjs/types/list`](../list/module.f.js)
already folds, which `zlib`'s `noiseScan` shows, so a proof that wants `n`
values takes them with the list operations it has. Mulberry32 is the
candidate: it is the one with a consumer that depends on its quality, and
its state is one 32-bit number.

Each site then imports the step and keeps only what is its own — the
weights in `sizeOf`, the word list in `zlib`. A site whose expectations
are pinned to its present sequence re-records them in the pull request
that moves it, one site per pull request.

### Drawbacks

- A pinned expectation that depends on the sequence changes with it. Most
  sites compare an implementation with a model on the same draws and pin
  nothing; `from_fast/random`'s pinned seeds are the known exception.
- Threading a seed is noisier than calling a closure. The `.mjs` proofs may
  keep a two-line closure over the pure step until they move; the step is
  still spelled once.
- This is a module with one job and, per site, a saving of two or three
  lines. The return is the question above answered once, and one fewer
  reason for a proof to be `.mjs`.

### Tasks

- [ ] `fjs/types/random` with `next`, `below` and `pick`, and its proof.
- [ ] `fjs/ir/runtime/heap`: one `random` in `testlib.mjs` over the step,
      for both proofs.
- [ ] The two xorshift `words`.
- [ ] `ref_map`'s proof, `zlib`'s `testlib` and `differential.proof.f.js`.
- [ ] `fjs/ir/from_fast/random`'s `rng`, with
      [its own issue](../../ir/from_fast/random/todo/generators-in-fjs.md).

### Related

- [The random programs' generators](../../ir/from_fast/random/todo/generators-in-fjs.md)
  — the largest consumer, and where the module was first named.
- [Host proofs for effects only](../../../todo/host-proofs-for-effects-only.md)
  — a mutating generator is one of the non-effects that keep a proof in
  `.mjs`.
