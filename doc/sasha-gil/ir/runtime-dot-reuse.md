# runtime.dot reuse in Code IR — evidence

Investigation of whether Sergey's common member dispatcher
[`runtime.dot`](../../../fjs/js/runtime/module.f.js) can replace duplicated
member-dispatch logic on the Code IR / WASM path. No production lowering,
IR core, linker, or runtime change. Baseline: `main`
`852a6536b3c2e0df10439e379ff82b4048b7110e`, Node 26.15.0.

Witnesses live in [`runtime-dot-reuse/`](./runtime-dot-reuse/). Each
program imports the real common body or calls a language member; none
copies a semantic implementation. [Reproduction](#reproduction) runs
every witness on the interpreter and on WASM. Related planning remains
[`fjs/todo/reuse-common-runtime-in-ir.md`](../../../fjs/todo/reuse-common-runtime-in-ir.md)
and [`fjs/js/todo/runtime-members.md`](../../../fjs/js/todo/runtime-members.md).
This PR does not take that `todo/` file; W6 is
[#4791](https://github.com/functionalscript/functionalscript/pull/4791).
The silent optional `map` and `concat` answers are tracked in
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
`at`/`filter`/`every`/`charCodeAt` use `guardedMethod`. Optional `map` and
`concat` use `guarded`, which reads `l1.get`. Arrays do not own `map`, so
`[1,2].map?.(id)` lowers to a skip.

The duplicated logic is own-property shadowing, kind dispatch, optional
first-stage presence, and the nullish throw: once in `runtime.dot` plus
the executor, again in L1 per-name bodies, and a third time in lowering's
four-name optional table plus own-`get` fallback.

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
| [`opt-map.f.js`](./runtime-dot-reuse/opt-map.f.js) | `[1,2]` | `[1,2]` | `undefined` |
| [`opt-concat.f.js`](./runtime-dot-reuse/opt-concat.f.js) | `[1,2]` | `[1,2,7]` | `undefined` |
| [`opt-at.f.js`](./runtime-dot-reuse/opt-at.f.js) | `[1,2]` | `1` | `1` |
| [`opt-filter.f.js`](./runtime-dot-reuse/opt-filter.f.js) | `[0,1]` | `[1]` | `[1]` |
| [`own-map.f.js`](./runtime-dot-reuse/own-map.f.js) | `0` | `7` | `7` |
| [`own-undefined.f.js`](./runtime-dot-reuse/own-undefined.f.js) | `0` | throw | throw |
| [`own-undefined-opt.f.js`](./runtime-dot-reuse/own-undefined-opt.f.js) | `0` | `undefined` | `undefined` |
| [`noncallable.f.js`](./runtime-dot-reuse/noncallable.f.js) | `0` | throw | throw |
| [`noncallable-opt.f.js`](./runtime-dot-reuse/noncallable-opt.f.js) | `0` | throw | throw |
| [`opt-map.f.js`](./runtime-dot-reuse/opt-map.f.js) | `null` | throw | throw |
| [`recv-opt-map.f.js`](./runtime-dot-reuse/recv-opt-map.f.js) | `null` | `undefined` | `undefined` |
| [`recv-opt-map.f.js`](./runtime-dot-reuse/recv-opt-map.f.js) | `[1,2]` | `[1,2]` | `undefined` |
| [`order-map.f.js`](./runtime-dot-reuse/order-map.f.js) | `[1]` | throw `arg` | throw `arg` |
| [`order-map.f.js`](./runtime-dot-reuse/order-map.f.js) | `null` | throw, argument unevaluated | throw, argument unevaluated |
| [`skip-map.f.js`](./runtime-dot-reuse/skip-map.f.js) | `[1]` | throw `skipped` | `undefined` (arguments skipped) |
| [`skip-undefined.f.js`](./runtime-dot-reuse/skip-undefined.f.js) | `0` | `undefined` | `undefined` |
| [`recv-opt-skip.f.js`](./runtime-dot-reuse/recv-opt-skip.f.js) | `null` | `undefined` | `undefined` |
| [`concat-none.f.js`](./runtime-dot-reuse/concat-none.f.js) | `[1,2]` | `[1,2]` | `[1,2]` |
| [`concat-undef.f.js`](./runtime-dot-reuse/concat-undef.f.js) | `[1,2]` | `[1,2,undefined]` | `[1,2,undefined]` |
| [`map-missing.f.js`](./runtime-dot-reuse/map-missing.f.js) | `[1,2]` | throw | throw |
| [`at-undef.f.js`](./runtime-dot-reuse/at-undef.f.js) | `[1,2]` | `1` | `1` |
| [`at-missing.f.js`](./runtime-dot-reuse/at-missing.f.js) | `[1,2]` | `1` | lower refused: `at` with other than one argument |
| [`filter-missing.f.js`](./runtime-dot-reuse/filter-missing.f.js) | `[0,1]` | throw | lower refused: `filter` with other than one argument |
| [`concat-wrap.f.js`](./runtime-dot-reuse/concat-wrap.f.js) | `[1,2]` | `[1,2,7]` | `[1,2,7]` |
| [`map-wrap.f.js`](./runtime-dot-reuse/map-wrap.f.js) | `[1,2]` | `[1,2]` | `[1,2]` |

`null.map?.(f)` throws: optional call still reads the member. `null?.map?.(f)` skips.

Optional `map` and `concat` on an array are the silent WASM answers
`undefined`. Lowering is unchanged on this branch; the inputs stay
tracked in
[`optional-map-concat.md`](../../../fjs/ir/from_fast/todo/optional-map-concat.md)
until lowering refuses them or matches the interpreter.

## Unchanged dispatcher

| Program | Result |
| --- | --- |
| [`dot-wrap.f.js`](./runtime-dot-reuse/dot-wrap.f.js) imports real `runtime.dot` | FAST succeeds (17 statements); first lower refusal: `charCodeAt is not in this slice` |
| [`member-map.f.js`](./runtime-dot-reuse/member-map.f.js) imports real `member` | first lower refusal: `slice is not in this slice` |
| [`charcode.f.js`](./runtime-dot-reuse/charcode.f.js) | smallest `charCodeAt` refusal |
| [`slice.f.js`](./runtime-dot-reuse/slice.f.js) | smallest `slice` refusal |

Importing `dot` pulls `codePointAt` → `charCodeAt` and `startsWith` →
`slice`. Those helper calls are unbound, and `charCodeAt is not in this
slice` and `slice is not in this slice` are the first lowering refusals
of unchanged `dot-wrap.f.js` and of the `{ member }` import. Binding them
leaves the next refusal, or a successful lower, still to measure.
Importing
[`fjs/js/runtime/module.f.js`](../../../fjs/js/runtime/module.f.js) also
pulls other names that the WASM self-compile has not exercised.
Limitation class: lowering / helper binding. Optional `map` is a separate
lowering / dispatch limit. Missing common `at`/`filter` bodies are a
third limit: `dot` cannot yet replace those L1 rows.

## Smallest migration

Keep the working L1 baseline. Bind `charCodeAt` and `slice` helper calls,
then recompile unchanged `dot-wrap.f.js` and report whatever refusal
comes next, or that it lowers. `charCodeAt` and `slice` are the first
refusals; a later refusal or a successful lower is still to measure.
Lower every optional member call through one two-stage presence check
rather than extending the four-name table. Substitute compiled common
`map`/`concat` bodies only after `dot` compiles. Coordinate any
`from_fast` edit with the bootstrap owner. Do not add a second dispatcher
or copy member bodies.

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

Windows PowerShell uses `.\dev.ps1` in place of `./dev.sh`. Node 26.15.0.
The first measurement was on baseline
`852a6536b3c2e0df10439e379ff82b4048b7110e`. The same script is the check
after a later merge of `main`.
