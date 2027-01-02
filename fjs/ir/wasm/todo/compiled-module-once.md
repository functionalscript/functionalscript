## The checked chains and a compiled module, written once

**Priority:** P4
**Status:** open

### Problem

A host proof of the IR starts from a module of the IR and needs it on the
host's WebAssembly engine. The way there is one expression, and the
proofs each write it out.

**The chain.** [`pipeline`](../../pipeline/module.f.js) exports the
profiles (`wasmChecked`, `cChecked`, …) and the runners over a profile
(`readyOf`, `ownedReadyOf`), but not their application, which is what a
reader wants. So each reader binds it, under the same doc comment:

```js
/** What the WASM emitter reads of a module that has its own `dup` and `drop`. */
const ownedWasm = ownedReadyOf(wasmChecked)

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)
```

At `dfd52a8`, thirty-five files under `fjs/ir` held one or both of these
lines: most are proofs, and [`bridge-b1`](../../bridge-b1/module.f.js) is
a module. The C pair, `readyOf(cChecked)` and `ownedReadyOf(cChecked)`,
is bound the same way in the C proofs.

**The compiled module.** From the chain to the engine is

```js
new WebAssembly.Module(new Uint8Array(write(emit(assertOk(readyWasm(m))))))
```

and at the same commit about twenty proofs wrote that expression, as a
local `compile`, `compiled` or `compiledOf`, or inline: the proofs of
[`runtime`](../../runtime/any/proof.mjs)'s `any`, `number`, `functions`,
`heap` and `string`, each of
[`from_fast/link`](../../from_fast/link/module.f.js)'s, the C proof's WASM
twin, the benchmark. They differ in three small ways that the copies
hide: the chain (`readyWasm` or `ownedWasm`), the emitter's two flags,
and `new Uint8Array(…)` against `Uint8Array.from(…)`, which is no
difference at all.

The one shared spelling is `compiledOf`, and it is exported by a proof:
[`proof.mjs`](../proof.mjs) defines it and the other proofs of this
directory import it from there, which is the shape
[proof fixtures in a testlib](../../../todo/proof-fixtures-in-testlib.md)
asks to end. [`testlib.mjs`](../testlib.mjs), which is "what the host
proofs of the emitter share", already imports `write`, `emit` and the
chain, and builds a `WebAssembly.Module` of its own inside `run`.

### Proposal

- `pipeline` exports the four applications under the names every reader
  already gives them: `readyWasm`, `ownedWasm`, `readyC`, `ownedC`. The
  doc comment is written once, beside the profile it applies.
- `testlib.mjs` exports the compiled module: `compiledOf(m)` for a module
  with its own `dup` and `drop`, as today, and the same over `readyWasm`
  for one without, each taking the emitter's flags where a proof asks for
  them. `run` reads it too.
- The proofs import both. A proof that compiles a module of another
  profile, as [`string/narrow`](../../runtime/string/narrow/proof.mjs)
  does for the checked and the release one, passes the profile and keeps
  no expression of its own.

This is a move of text, with no proof's cases changed, so it can land one
directory at a time.

### Tasks

- [ ] Export `readyWasm`, `ownedWasm`, `readyC` and `ownedC` from
      `pipeline`; replace the local bindings.
- [ ] Move `compiledOf` from `proof.mjs` to `testlib.mjs`, with the
      variant over `readyWasm` and the emitter's flags.
- [ ] The proofs under `fjs/ir/wasm`, then `runtime`, then
      `from_fast/link`, then the rest, import it.

### Related

- [Proof fixtures in a testlib](../../../todo/proof-fixtures-in-testlib.md) —
  the rule that `compiledOf`'s home breaks.
- [One loader](../../l0/host/todo/one-loader.md) — the half after this
  one, a compiled module to its instance, which is shared already.
- [The C compilers of the host](../../c/todo/host-compilers-once.md) —
  the same proofs' other shared preamble.
- [Box words in the host proofs](../../todo/proof-box-words.md) — what
  the same proofs read of an answer.
