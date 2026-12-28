# runtime.dot reuse in Code IR — evidence

Investigation of whether Sergey's common member dispatcher
[`runtime.dot`](../../../fjs/js/runtime/module.f.js) can replace duplicated
member-dispatch logic on the Code IR / WASM path. Recorded on 2026-12-20
from `main` `852a6536b3c2e0df10439e379ff82b4048b7110e`, and brought up to
date on 2026-12-28 with a run of every witness on `main`
`eb6adfe6479d1da778ffcda2c5e56511b564b070`, Node 26.15.1.
[What changed](#what-changed-since-the-first-record) lists the answers
that differ between the two.

Witnesses live in [`runtime-dot-reuse/`](./runtime-dot-reuse/). Each
program imports the real common body or calls a language member; none
copies a semantic implementation. [Reproduction](#reproduction) runs
every witness on the interpreter and on WASM. Related planning remains
[`fjs/todo/reuse-common-runtime-in-ir.md`](../../../fjs/todo/reuse-common-runtime-in-ir.md)
and [`fjs/js/todo/runtime-members.md`](../../../fjs/js/todo/runtime-members.md).
The guarded calls of `map` and `concat` that lowering refuses are tracked in
[`optional-map-concat.md`](../../../fjs/ir/from_fast/todo/optional-map-concat.md).

## Dispatch today

`runtime.dot(self, key)` assumes a non-nullish receiver, returns an own
enumerable property (including explicit `undefined`), else the `member`
body's first-stage answer, else `undefined`. The EDAG interpreter and
NaNVM ask it before their native tables. Common bodies exist for
`startsWith`, `codePointAt`, `map`, `concat`, `reduce` and `reduceRight`.
`at` and `filter` are still `todo` in the typed inventory.

L1 answers the same calls with per-name bodies (`mapMethod`,
`concatMethod`, `at`, `filter`) whose fallback is `call(get(o, name), …)`.
Lowering sends unguarded `map`/`concat` to those L1 bodies. Optional
`at`/`filter`/`every`/`charCodeAt` use `guardedMethod`. An optional call
of any other built-in member name, `map` and `concat` among them, is
refused: `l1.get` reads own properties only, so the general guarded call
would skip a method that the array has.

The duplicated logic is own-property shadowing, kind dispatch, optional
first-stage presence, and the nullish throw: once in `runtime.dot` plus
the executor, again in L1 per-name bodies, and a third time in lowering's
four-name optional table.

## Executed results

Interpreter: EDAG `memo` with the package runtime. WASM: ordinary
`resolve → toFast → lowerMade → lifetime → check → emit → loadProgram`,
release and debug heaps. Debug matched release on every compiled case.

| Program | Input | Interpreter | WASM |
| --- | --- | --- | --- |
| [`map.f.js`](./runtime-dot-reuse/map.f.js) | `[1,2]` | `[1,2]` | `[1,2]` |
| [`map.f.js`](./runtime-dot-reuse/map.f.js) | `'ab'` | throw | throw |
| [`map.f.js`](./runtime-dot-reuse/map.f.js) | `null` | throw | throw |
| [`concat.f.js`](./runtime-dot-reuse/concat.f.js) | `[1,2]` | `[1,2,7]` | `[1,2,7]` |
| [`at.f.js`](./runtime-dot-reuse/at.f.js) | `[1,2]` | `1` | `1` |
| [`at.f.js`](./runtime-dot-reuse/at.f.js) | `{a:1}` | throw | throw |
| [`filter.f.js`](./runtime-dot-reuse/filter.f.js) | `[0,1]` | `[1]` | `[1]` |
| [`filter.f.js`](./runtime-dot-reuse/filter.f.js) | `'ab'` | throw | throw |
| [`opt-map.f.js`](./runtime-dot-reuse/opt-map.f.js) | `[1,2]` | `[1,2]` | refused: `the guarded call of map is not in this slice` |
| [`opt-concat.f.js`](./runtime-dot-reuse/opt-concat.f.js) | `[1,2]` | `[1,2,7]` | refused: `the guarded call of concat is not in this slice` |
| [`opt-at.f.js`](./runtime-dot-reuse/opt-at.f.js) | `[1,2]` | `1` | `1` |
| [`opt-filter.f.js`](./runtime-dot-reuse/opt-filter.f.js) | `[0,1]` | `[1]` | `[1]` |
| [`own-map.f.js`](./runtime-dot-reuse/own-map.f.js) | `0` | `7` | `7` |
| [`own-undefined.f.js`](./runtime-dot-reuse/own-undefined.f.js) | `0` | throw | throw |
| [`own-undefined-opt.f.js`](./runtime-dot-reuse/own-undefined-opt.f.js) | `0` | `undefined` | refused: `the guarded call of map is not in this slice` |
| [`noncallable.f.js`](./runtime-dot-reuse/noncallable.f.js) | `0` | throw | throw |
| [`noncallable-opt.f.js`](./runtime-dot-reuse/noncallable-opt.f.js) | `0` | throw | refused: `the guarded call of map is not in this slice` |
| [`opt-map.f.js`](./runtime-dot-reuse/opt-map.f.js) | `null` | throw | refused: `the guarded call of map is not in this slice` |
| [`recv-opt-map.f.js`](./runtime-dot-reuse/recv-opt-map.f.js) | `null` | `undefined` | refused: `the guarded call of map is not in this slice` |
| [`recv-opt-map.f.js`](./runtime-dot-reuse/recv-opt-map.f.js) | `[1,2]` | `[1,2]` | refused: `the guarded call of map is not in this slice` |
| [`order-map.f.js`](./runtime-dot-reuse/order-map.f.js) | `[1]` | throw `arg` | throw `arg` |
| [`order-map.f.js`](./runtime-dot-reuse/order-map.f.js) | `null` | throw, argument unevaluated | throw, argument unevaluated |
| [`skip-map.f.js`](./runtime-dot-reuse/skip-map.f.js) | `[1]` | throw `skipped` | refused: `the guarded call of map is not in this slice` |
| [`skip-undefined.f.js`](./runtime-dot-reuse/skip-undefined.f.js) | `0` | `undefined` | refused: `the guarded call of map is not in this slice` |
| [`recv-opt-skip.f.js`](./runtime-dot-reuse/recv-opt-skip.f.js) | `null` | `undefined` | refused: `the guarded call of map is not in this slice` |
| [`concat-none.f.js`](./runtime-dot-reuse/concat-none.f.js) | `[1,2]` | `[1,2]` | `[1,2]` |
| [`concat-undef.f.js`](./runtime-dot-reuse/concat-undef.f.js) | `[1,2]` | `[1,2,undefined]` | `[1,2,undefined]` |
| [`map-missing.f.js`](./runtime-dot-reuse/map-missing.f.js) | `[1,2]` | throw | throw |
| [`at-undef.f.js`](./runtime-dot-reuse/at-undef.f.js) | `[1,2]` | `1` | `1` |
| [`at-missing.f.js`](./runtime-dot-reuse/at-missing.f.js) | `[1,2]` | `1` | `1` |
| [`filter-missing.f.js`](./runtime-dot-reuse/filter-missing.f.js) | `[0,1]` | throw | throw |
| [`concat-wrap.f.js`](./runtime-dot-reuse/concat-wrap.f.js) | `[1,2]` | `[1,2,7]` | `[1,2,7]` |
| [`map-wrap.f.js`](./runtime-dot-reuse/map-wrap.f.js) | `[1,2]` | `[1,2]` | `[1,2]` |

`null.map?.(f)` throws: optional call still reads the member. `null?.map?.(f)` skips.

A refusal is of the whole program at lowering, so it stands for every
input. No witness gets a plausible wrong answer. The refused calls stay
tracked in
[`optional-map-concat.md`](../../../fjs/ir/from_fast/todo/optional-map-concat.md)
until lowering matches the interpreter.

Where both throw, the thrown values are not always the same: `map-missing.f.js`
throws the text `Array.prototype.map: not a function` on the interpreter,
which runs the common body, and L1's `TypeError: unexpected type` on WASM.

## Unchanged dispatcher

| Program | Result on WASM, both heaps |
| --- | --- |
| [`dot-wrap.f.js`](./runtime-dot-reuse/dot-wrap.f.js) imports real `runtime.dot` | FAST succeeds (17 statements), it lowers, and answers the function that `dot` finds |
| [`member-map.f.js`](./runtime-dot-reuse/member-map.f.js) imports real `member` | FAST succeeds (18 statements), it lowers, and the common `map` answers `[1,2]` |
| [`charcode.f.js`](./runtime-dot-reuse/charcode.f.js) | `97`, as the interpreter |
| [`slice.f.js`](./runtime-dot-reuse/slice.f.js) | `'a'`, as the interpreter |

So the unchanged dispatcher and the unchanged member table compile and
run. Importing `dot` pulls `codePointAt` → `charCodeAt` and `startsWith` →
`slice`, which lowering binds to L1. Two limits remain before `dot` could
replace L1's rows: the refused optional calls above, and the missing
common bodies of `at` and `filter`.

## Smallest migration

Keep the working L1 baseline. Substitute a compiled common body for L1's
only after its answers, its ownership on a throw and its cost are compared
with L1's. Lower every optional member call through one two-stage
presence check rather than extending the four-name table. Do not add a
second dispatcher or copy member bodies.

## What changed since the first record

| Witness | On `852a6536b3` | Now | Changed by |
| --- | --- | --- | --- |
| `dot-wrap.f.js`, `charcode.f.js` | refused: `charCodeAt is not in this slice` | runs | [#4812](https://github.com/functionalscript/functionalscript/pull/4812) |
| `member-map.f.js`, `slice.f.js` | refused: `slice is not in this slice` | runs | [#4812](https://github.com/functionalscript/functionalscript/pull/4812) |
| the witnesses with `map?.(…)` or `concat?.(…)` | compiled; on an array the call was skipped and answered `undefined` | refused | [#4812](https://github.com/functionalscript/functionalscript/pull/4812) |
| `at-missing.f.js`, `filter-missing.f.js` | refused: other than one argument | as the interpreter: `1`, and a throw | [#4816](https://github.com/functionalscript/functionalscript/pull/4816) |

## Reproduction

The table above is what
[`runtime-dot-reuse.run.mjs`](./runtime-dot-reuse.run.mjs) prints. The
interpreter is EDAG `memo` with the package runtime
(`fjs/js/runtime/gen.edag.js`). WASM is the ordinary path
`resolve → toFast → lowerMade → lifetime → check → emit → loadProgram`,
once with the release heap (with D1, the default) and once with the debug heap
(`debug: true`). Each JSON line is one program and one input: `interp`,
`wasm` and `debug`. A lowering refusal is `{ refuse: "lower", message }`.
A throw is `{ ok: false, throw }`. `undefined` prints as
`{ undefined: true }`. An interpreter throw whose value does not convert
prints `{ throw: { undefined: true } }`. When FAST succeeds, the line
also carries `fastCount`, the number of FAST statements. The last line
reports `debugMismatches`; the recorded run had none.

From the repository root, after `./dev.sh npm ci`:

```sh
./dev.sh node --version
./dev.sh node doc/sasha-gil/ir/runtime-dot-reuse.run.mjs
./dev.sh node doc/sasha-gil/ir/runtime-dot-reuse.run.mjs opt-map.f.js
./dev.sh node doc/sasha-gil/ir/runtime-dot-reuse.run.mjs opt-concat.f.js
./dev.sh node doc/sasha-gil/ir/runtime-dot-reuse.run.mjs dot-wrap.f.js
./dev.sh node doc/sasha-gil/ir/runtime-dot-reuse.run.mjs member-map.f.js
```

Windows PowerShell uses `.\dev.ps1` in place of `./dev.sh`. The same script
is the check after a later merge of `main`.
