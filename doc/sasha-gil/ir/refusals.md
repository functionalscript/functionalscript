# Refusals of valid FJS on the IR path

Inventory, 2026-12-21, at `main` 9d92701. Step 1 of the plan in
[formal-verification.md](./formal-verification.md#order-of-work) (E1):
which valid FunctionalScript the FAST → IR → WASM path refuses today,
why, and what kind of refusal each one is. It changes no code.

**Update, 2026-12-24.** The whole corpus ran again, at `main` 63a2066 and
at c1f80f1. R1–R4, R7–R9 and R11–R14 are fixed (R14 is a defect that
the second run found), and so is the host defect of a throw in `init`.
E1 and E2 are fixed after that run (2026-12-25).

**Update, 2026-12-30.** Seven more kinds, R15–R21, were found on
2026-12-28 by compiling this repository's own modules, and all are fixed.
The whole corpus, with a witness of each but R15, ran again at `main`
487013b ([the fourth run](#the-fourth-run)): of the valid programs only
R5, R6 and R10 are left.

The text below keeps the counts and line numbers of 2026-12-21, and marks
what was fixed since; [the second](#the-second-run),
[the third](#the-third-run) and [the fourth run](#the-fourth-run) have
the new counts.

A refusal is a question of **completeness**, not of soundness
([formal-verification.md](./formal-verification.md), point 3): the
compiler stays correct while it refuses, but a program that
[the specification](../../../spec/README.md) admits does not compile. A
refusal that comes at run time, an L1 body that throws "not in this
slice", counts as a refusal too (ChatGPT's review in the same note: "a
fallback must not move the refusal into L1").

## Summary

502 programs were compiled the way the compiler's own build compiles
([compiler-wasm.mjs](./compiler-wasm.mjs)), and each program that
compiled was run on the JS host and compared with Node: a witness with
its inputs, an example with one call of no arguments. The path refuses
**13 kinds of valid program**: 9 at compile time, 2 at run time, and 2
whose message shows a defect in the lowering, not a design limit. Every
other program that compiled gave Node's answer, throws included, but
one: a throw while the module's constants are made (the example
`export default [1, 2][5].x`) reaches the host as a bare trap,
`unreachable`, where Node throws a `TypeError`. The loader runs `init`
and reads a trap of it as the engine's, without asking the Heap for a
pending throw (`fjs/ir/l0/host/load.mjs`); the program fails in both, but
the value it threw is lost. That is a host defect, not a refusal, and it
is fixed: since [#4924](https://github.com/functionalscript/functionalscript/pull/4924)
the loader throws the value that the constant threw.

| # | Valid FJS | What the path says | Class | Generic fix |
| --- | --- | --- | --- | --- |
| R1 | `Boolean(x)` | `Boolean is not in this slice` | not built; fixed by [#4888](https://github.com/functionalscript/functionalscript/pull/4888) | L1's `toBoolean`, which exists; the lowering has no case for the EDAG's `Boolean` |
| R2 | `+x` | `+ of one operand is not in this slice` | not built; fixed by [#4888](https://github.com/functionalscript/functionalscript/pull/4888) | L1's `toNumber`, which throws on a bigint as `+` must |
| R3 | `Math.round`, `Math.fround`, `encodeURIComponent` | `Math.round is not in this slice` | not built; fixed by [#4976](https://github.com/functionalscript/functionalscript/pull/4976) | an L1 body each, bound in `from_fast/bind` beside the other statics |
| R4 | a function the parser recognizes as `structEq` (the source in `fjs/types/object/struct_eq/source.f.js`) | `structEq is not in this slice` | not built; fixed by [#4977](https://github.com/functionalscript/functionalscript/pull/4977) | bind the helper to an L1 body, or keep the user's own function |
| R5 | `String(f)`, `` `${f}` `` of a function | `the text of a function that a program makes is not in this slice` | not built | function text from the EDAG ([function-source exception](../../../spec/principles/function-text/README.md)): a string constant per function template |
| R6 | `f.toString()` of a function | compiles; throws L1's `functionText` `TypeError` at run time | run time | same as R5 |
| R7 | `a ** b` whose result is not exact, `2 ** 0.3`, `3 ** -1`, `10 ** 0.5` | compiles; throws L1's `inexactPower` `RangeError` at run time | run time, by choice; fixed by [#4979](https://github.com/functionalscript/functionalscript/pull/4979) | the host's `pow` ([host contract](./host-contract.md)); before it, Sasha chose exact cases only on 2026-12-16 |
| R8 | more than 8 functions in one local group (functions a function defines that call each other) | `a group of 9 functions is not in this slice: a group holds at most 8` | limit; fixed by [#4969](https://github.com/functionalscript/functionalscript/pull/4969) | a member index that does not live in the 3 low bits of the group's address |
| R9 | `at`, `every`, `filter`, `charCodeAt` with other than one argument: `a.at()`, `a.at(0, b)`, `a.every(f, t)`, `s.charCodeAt()` | `a call of the method at with other than one argument is not in this slice` | guard; fixed by [#4816](https://github.com/functionalscript/functionalscript/pull/4816) | one argument rule for all L1 methods: a missing one is `undefined`, an extra one is evaluated and dropped |
| R10 | a guarded call of a prototype method other than those four: `a.map?.(f)` | `the guarded call of map is not in this slice` | guard, kept | Sasha kept this refusal on 2026-12-20; `a.at?.(0)` compiles |
| R11 | a call or spread of a parenthesized optional chain: `(a?.f)(b)`, `(o?.a.f)(...[i, 2])` | `a guarded or asserted step after ?. is not in this slice` | guard; fixed by [#4962](https://github.com/functionalscript/functionalscript/pull/4962) | the chain's value first, then an ordinary call of it; `(a?.x).y` and `(a?.x)[0]` compile |
| R12 | a module constant object with a repeated key, `const c = { p: 1, p: 2 }` | `#c0: a product names p twice` | defect; fixed by [#4886](https://github.com/functionalscript/functionalscript/pull/4886) | the record (product) of a constant keeps the last value of a key, as JavaScript does; the same literal of parameters compiles |
| R13 | a module constant made by a call that reads an item and then a member of its argument: `const f = p => p[1].y; const c = f([4, { y: 5 }])` | `#c0: no import 1` | defect; fixed by [#4885](https://github.com/functionalscript/functionalscript/pull/4885) | `imported` in `from_fast/flow` reads a number key as an import's slot; it should look only at reads of an import |
| R14 | a `throw` of a value whose type the lowering knows as a number, a boolean or a bigint literal: `throw 1`, `throw true`, `throw Number(a) + 1`, `throw 1n` (found on 2026-12-24) | `any.throw's v is any, not f64c`; `not bool`, `not f64` and `not int(1, 1)` for the others | defect; fixed by [#4956](https://github.com/functionalscript/functionalscript/pull/4956) | box the value to `any` before `Functions.throw`, in the `throw` case of `from_fast/flow`; `throw 'text'` and `throw a` of a parameter compile |
| R15 | an exported function read as a value, `export const f = c => () => f(c)`, or one function under two exports, `export const g = f` | `a function as a value is not in this slice`; `g exports the same function as f` | not built; fixed by [#5094](https://github.com/functionalscript/functionalscript/pull/5094) | an export has the one shared constant that every other function of the module has |
| R16 | an inlined function that returns values of several types, one of them early: `if (o === k) { return true }`, then `return p[0]` | `a loop whose breaks before the end of its body give bool, any, which no one type holds` | not built; fixed by [#5094](https://github.com/functionalscript/functionalscript/pull/5094) | each exit is boxed to `any` where no one type holds them all |
| R17 | a `const` of an `else if` arm that an early exit and two variables of the loop's state read, which FAST defines as `lazy` | `a lazy definition is not in this slice` | not built; fixed by [#5105](https://github.com/functionalscript/functionalscript/pull/5105) | a FAST to FAST pass, [`from_fast/lazies`](../../../fjs/ir/from_fast/lazies/module.f.js), evaluates it where it is first read; past the pass's limit of copies a function is still refused |
| R18 | a module constant whose object literal a field and an array share: `const t = { index: 0 }; return { t, exit: [t] }`, called by a constant | `#c0: an item of an array is a value of any, and item 0 is { index: f64c }` | defect; fixed by [#5085](https://github.com/functionalscript/functionalscript/pull/5085) | the lowering of a constant takes D1's decisions, as a function's does |
| R19 | arithmetic of bigint literals that divides by zero, `5n / 0n`, passes 64 bits, or is of a literal that an inlined function takes, `abs(10n)` | `div of int(5, 5) and int(0, 0): …`; `mul of … needs more than one word`; `an item of an array is a value of any, and item 0 is int(-10, 10)` | defect; fixed by [#5106](https://github.com/functionalscript/functionalscript/pull/5106) | L1's operators, as for any other bigint |
| R20 | `const { abs } = Math` read as a value, `xs.map(abs)`, and `sqrt` likewise | `a function as a value is not in this slice` | not built; fixed by [#5106](https://github.com/functionalscript/functionalscript/pull/5106) | the value of the static under its own name |
| R21 | a record given to two calls of a function that the lowering calls as a value: an import of a linked module, or any function called in a method of a constant table | `an argument of a call is a value of any, and argument 0 is { x: f64c }` | defect; fixed by [#5106](https://github.com/functionalscript/functionalscript/pull/5106) | D1 sees such a call as the lowering makes it, so the record is an object |

Two more refusals are about the program's entry, not its body, and
hold for any driver that exports `main`:

| # | Valid FJS | What the path says | Class |
| --- | --- | --- | --- |
| E1 | a `main` that is a value, `export default [1, 2]` | `main: an export that is not a function is not in this slice` | not built; fixed by [#4996](https://github.com/functionalscript/functionalscript/pull/4996) |
| E2 | a `main` with a rest parameter, `export default (...a) => a` | `main: a rest parameter is not in this slice` | not built; fixed by [#5007](https://github.com/functionalscript/functionalscript/pull/5007) |

Each program behind E1 and E2 compiled once wrapped as `() => f` or
`(a, b) => f(a, b)`: 44 of the 47 spec examples that stopped there.

## The classes

| Class | Meaning | Here |
| --- | --- | --- |
| outside F | the front end refuses it as the specification says; not the IR's | `"\x41"` in double quotes, a non-ASCII identifier, U+00A0 as whitespace, array holes, a `switch` case that falls through |
| not built | the construct has no lowering yet; a generic one through `any` and L1 would always apply | R1–R5, R15–R17, R20, E1, E2 |
| run time | it compiles, and L1 throws where JavaScript answers | R6, R7 |
| limit | a fixed bound of a representation | R8 |
| guard | the construct is lowered, but a special path refuses a shape of it instead of falling back | R9–R11 |
| defect | the message is an inconsistency of the lowering, not a limit anyone chose | R12–R14, R18, R19, R21 |

The generic-fallback rule (step 2 of the plan) would turn every row of
"not built" and "guard" into a fallback. The defects are bugs to fix on
their own.

## Method

Route: the driver's ([compiler-wasm.mjs](./compiler-wasm.mjs)),
`resolve` → `toFast` → `lowerMade` with L1 linked, D1 on and an inline
limit of 5000 → `lifetime` → `check` → `emit`, then `loadProgram` of
the JS host. Node 26.15.1. A program is a module whose default export is
the subject; a wrapper exports it as `main`.

| Corpus | Programs | Compiled | Note |
| --- | --- | --- | --- |
| the compiler demo's examples, one list for every stage (`fjs/compiler/examples`, from `spec/*/module.f.js`) | 70 | 17 as written, 44 more wrapped | 47 stop at E1 or E2 first. The 9 left: R1, R11, R12 and R13 (one example each, R1, R12 and R13 once wrapped), 3 outside F, a parse error, and a cyclic import that refers to a file the demo supplies |
| witnesses: one or more per construct (every operator, conversion, property access and optional chain form, literal, destructuring, function and control-flow form, static, and every admitted Array, String and Number method, each of parameters so EDAG cannot fold it), then follow-ups (groups, imports, JSON, captures, lazy definitions, loops with `return`/`break`/`throw`, nested `for…of`, records through loops and calls) | 247 | 224 | of the 23 refused, 2 are outside F (array holes, a `switch` case that falls through); the rest are R1–R5, R8–R13 |
| the record and identity cases of the D1 work | 45 | 45 | |
| each admitted method with each argument count from 0 to its maximum + 1 | 140 | 133 | the 7 refused are R9 |

A program the parser refuses was checked against the specification
before it was called outside F.

The programs and the runner are this note's companions:
[refusals.witnesses.mjs](./refusals.witnesses.mjs) holds the witnesses
with their inputs, and [refusals.run.mjs](./refusals.run.mjs) compiles,
runs and compares them and the examples.

### Running it

From the repository root, with Node 26:

```sh
node doc/sasha-gil/ir/refusals.run.mjs /tmp/refusals > refusals.jsonl
node doc/sasha-gil/ir/refusals.run.mjs /tmp/refusals op-plus lg9
```

It writes each program into a directory of its own under the first
argument and prints one JSON line per program; given ids, it runs only
those. The whole corpus takes about 4 minutes.

### The second run

2026-12-24, `main` 63a2066, the same 502 programs:

| Corpus | Programs | Compiled | Left |
| --- | --- | --- | --- |
| the examples | 70 | 17 as written, 46 more wrapped | R11, R14 (`Boolean({ valueOf: () => { throw 1 }, … })`, which stopped at R1 before), 3 outside F, the parse error and the cyclic import |
| witnesses, with the 45 record and identity cases | 292 | 280 | R3, R4, R5, R8, R10, R11, and 2 outside F |
| each admitted method with each argument count | 140 | 140 | none |

Every program that compiled gave Node's answer, throws included, but the
witnesses of R6 and R7. Three witnesses of R14 were added after the run
(`throw-number`, `throw-boolean`, `throw-computed`); all three were
refused. Since [#4956](https://github.com/functionalscript/functionalscript/pull/4956)
they and the `Boolean` example compile and answer as Node does.

### The third run

2026-12-24, `main` c1f80f1, 505 programs, the three of R14 among them:

| Corpus | Programs | Compiled | Left |
| --- | --- | --- | --- |
| the examples | 70 | 18 as written, 47 more wrapped | 3 outside F, the parse error and the cyclic import |
| witnesses, with the 45 record and identity cases | 295 | 290 | R5 (two witnesses), R10, and 2 outside F |
| each admitted method with each argument count | 140 | 140 | none |

Every program that compiled gave Node's answer, throws included, but the
witness of R6. Each valid example compiles, once wrapped where
it stops at E1 or E2.

### The fourth run

2026-12-30, `main` 487013b, 513 programs, eight new witnesses among them:

| Corpus | Programs | Compiled | Left |
| --- | --- | --- | --- |
| the examples | 70 | 65, all as written | 3 outside F, the parse error and the cyclic import |
| witnesses, with the 45 record and identity cases | 303 | 298 | R5 (two witnesses), R10, and 2 outside F |
| each admitted method with each argument count | 140 | 140 | none |

Every program that compiled gave Node's answer, throws included, but the
witness of R6. The new witnesses are `returns-mixed` (R16), `lazy-arms`
(R17), `const-nested` (R18), `bigint-div-zero`, `bigint-wide` and
`bigint-inlined` (R19), `math-renamed` (R20) and `record-shared` (R21). At
`main` 2a49bd1, before the fixes, all eight were refused with the messages
of the table. R15 has none: the runner exports only its wrapper `main`,
so a witness's own function is never an export. The fixture
[`exported.f.js`](../../../fjs/ir/from_fast/exported.f.js) stands for it.

### This repository as a corpus

R15–R21 come from another corpus: the `.f.js` files of this repository,
each lowered as a program (2026-12-28). Small witnesses had missed them,
since each needs a shape that a larger module makes: an early exit in an
inlined function, a table of functions, one record used twice. With the
fixes one module is known to be refused still, the proof of `fjs/nanvm`,
which reads the text of a function (R5).

## The refusal sites

`from_fast` has 92 sites that refuse, and the repository's tests reach
every one of them, since CI requires full coverage per directory. Most
are not reached by a program on the compiler's route:

| Sites | Where | On the compiler's route? |
| --- | --- | --- |
| "which a module lowered without the runtime does not import" (rest parameter, array, call of a value, throw, string literal, constants of Any, native rows) | `module.f.js`, `flow`, `numbers` | no: the route always links the runtime |
| a signature table's (`the signature has N parameters`, a float's or a bigint's range, `strictEquals of f64 and a string`) | `module.f.js`, `flow`, `numbers` | no: a linked program's values are `any` |
| L0's view, buildArray/buildObject, L1's native rows and error table | `module.f.js`, `view`, `link` | no: only L1's own source names them |
| `?.`, `?.()`, `typeof`, `in`, `tryFold`, `BigInt`, `String`, `**`, a spread, a computed key, where L1 is not linked | `module.f.js`, `flow` | no: L1 is linked |
| the default case of the value switch, `${tag} is not in this slice` | `module.f.js:1494` | yes: R1, R3, R4 |
| `+ of one operand` | `module.f.js:1378` | yes: R2 |
| function text | `module.f.js:1420` | yes: R5 |
| a group of more than 8 | `module.f.js:239` | yes: R8 |
| a method with other than one argument; a guarded call of another method; a step after `?.` | `module.f.js:936`, `:1449`, `:1217` | yes: R9–R11 |
| the main export is a value, has a rest parameter | `module.f.js:1819`, `:1518` | yes: E1, E2 |
| an import that no slot names | `flow/module.f.js:1001` | yes, by mistake: R13 |
| regions, loops and exits (`a return inside a loop`, `a break before the end of its loop's body`, `a loop that never breaks`, `a region that yields N values`) | `flow/module.f.js:699–751` | not found: `toFast` gives these shapes another form; 13 loop witnesses compiled |
| representation guards (`a loop parameter of any is given …`, `a call of { b: f64 } in a program`, `… which no one type holds`, a spread of a record) | `flow` | not found on 2026-12-21, when the 45 record cases compiled: they guard D1's products and floats against a place that wants `any`. Larger programs reach them: R16, R18, R19 and R21 |

The record refusal `a product names p twice` (R12) comes from the
products of `fjs/ir/module.f.js`, and the checker's and the lifetime
pass's errors (`check`, 100 sites; `lifetime`) state invariants of the
IR: on a valid program, one of them means the lowering emitted bad IR,
a defect, not a refusal. None was met on 2026-12-21; R14, of 2026-12-24,
is one, and the same program is refused at 9d92701 too: the inventory had
no witness that throws a number, a boolean or a bigint literal.

## What this does not cover

- **Size.** The witnesses are small. The compiler's own build is the
  large case, and it compiles since the self-compile of 2026-12-19;
  its known limit is V8's size of one function body, which the adaptive
  inline bound of the driver handles.
- **Values the host does not send.** A program receives what `host.own`
  admits; a value that only a program can make (a function of the
  program given back to it) was tested only through closures inside one
  call.
- **The C backend** (`fjs/ir/c`) and the open PRs (#4816, #4848, #4851,
  #4874) were not included.
- **Proof that a site is unreachable.** "Not found" in the table above is
  an empty search, not a proof. Lowering as rules (step 7) is where
  totality can be checked rule by rule.

## Next

Recommended order, each a small PR with its witness from the table: the
fallback rule (step 2), which takes in R10; R5 and R6 need a design
first. R1–R4, R7–R9, R11–R21, E1 and E2 are done.
