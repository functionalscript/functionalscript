## Optional calls of `map`, `concat` and most other methods are refused

**Priority:** P3
**Status:** open; the refusal is kept by choice (R10 of [refusals.md](../../../../doc/sasha-gil/ir/refusals.md))

### Problem

Lowering takes a guarded method call `o.name?.(…)` of a built-in member
only when `name` is in the four-name table `methods`: `charCodeAt`,
`at`, `every` and `filter`. It refuses every other built-in member name,
`map` and `concat` among them, with `the guarded call of map is not in
this slice`. The interpreter runs these programs, so this is valid FJS
that the path does not compile. It gives no wrong answer.

The witnesses, recorded in
[runtime.dot reuse](../../../../doc/sasha-gil/ir/runtime-dot-reuse.md):

- `[1,2].map?.(id)` — [`opt-map.f.js`](../../../../doc/sasha-gil/ir/runtime-dot-reuse/opt-map.f.js).
  The interpreter answers `[1,2]`.
- `[1,2].concat?.([7])` — [`opt-concat.f.js`](../../../../doc/sasha-gil/ir/runtime-dot-reuse/opt-concat.f.js).
  The interpreter answers `[1,2,7]`.
- [`skip-map.f.js`](../../../../doc/sasha-gil/ir/runtime-dot-reuse/skip-map.f.js):
  an array has `map`, so the interpreter evaluates the argument, which
  throws `skipped`.

Until [#4812](https://github.com/functionalscript/functionalscript/pull/4812)
these calls went through L1's `get`, which reads own properties only, and
answered `undefined` on an array. The refusal replaced that silent wrong
answer. [`optguard.proof.f.js`](../optguard.proof.f.js) pins it.

### Proposal

Lower every optional member call through one two-stage presence check, as
`runtime.dot` resolves it: first whether the receiver has the member, its
own or a built-in, and only then the arguments. Do not add names to the
table one by one.

### Related

- [runtime.dot reuse evidence](../../../../doc/sasha-gil/ir/runtime-dot-reuse.md) — the executed table
- [reuse the common runtime in IR](../../../todo/reuse-common-runtime-in-ir.md) — the wider reuse plan
