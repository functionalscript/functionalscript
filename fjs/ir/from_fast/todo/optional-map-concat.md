## Optional `map` and `concat` answer `undefined` on WASM

**Priority:** P2
**Status:** open

### Problem

Lowering sends a guarded method call `o.name?.(…)` to `guardedMethod`
only when `name` is in the four-name table `methods`: `charCodeAt`,
`at`, `every` and `filter`. Every other name, including `map` and
`concat`, goes through `guarded`, which reads the member with L1's
`get`. `get` reads an own property. An array does not own `map` or
`concat`, so the guarded call skips.

The failing inputs, recorded by the
[runtime.dot reuse witnesses](../../../../doc/sasha-gil/ir/runtime-dot-reuse.md):

- `[1,2].map?.(id)` — [`opt-map.f.js`](../../../../doc/sasha-gil/ir/runtime-dot-reuse/opt-map.f.js).
  The interpreter answers `[1,2]`. WASM answers `undefined`.
- `[1,2].concat?.([7])` — [`opt-concat.f.js`](../../../../doc/sasha-gil/ir/runtime-dot-reuse/opt-concat.f.js).
  The interpreter answers `[1,2,7]`. WASM answers `undefined`.

The same skip drops the argument: [`skip-map.f.js`](../../../../doc/sasha-gil/ir/runtime-dot-reuse/skip-map.f.js)
throws `skipped` on the interpreter and answers `undefined` on WASM.

This is silence: an unsupported optional call is answered with a
plausible wrong value. Track it until lowering refuses the call or
gives the interpreter's answer.

### Related

- [runtime.dot reuse evidence](../../../../doc/sasha-gil/ir/runtime-dot-reuse.md) — the executed table
- [reuse the common runtime in IR](../../../todo/reuse-common-runtime-in-ir.md) — the wider reuse plan
