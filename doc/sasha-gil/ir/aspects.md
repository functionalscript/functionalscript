# Aspects of the IR: what may import what

2026-12-24. **Decided by the owner (all five boundaries, option A each),
not built.** `fjs/ir` holds six aspects, and in seven places two or three
of them are written in one file or one record. This note names the
aspects, the rule between them, the places that break it on `main` at
6d4a7ea0, and the order of the steps that mend them. It builds on four
boundaries that are decided elsewhere and does not reopen them:
[the pass pipeline](./pass-pipeline.md), the shared term walker and
facts, [declared shapes](./declared-shapes.md) and the typed lowering.

## The six aspects

| # | Aspect | What it is | Where it lives today |
| --- | --- | --- | --- |
| 1 | Language | types, terms, the shape of a module and of an interface | `fjs/ir/module.f.js`, `types.ts`, `print`, `names` |
| 2 | Disciplines | typing, the effect `fails`, ownership, the order of evaluation | `check` and its folders |
| 3 | Passes and emitters | a module to a module, a module to a target | `lifetime`, `inline`, `records`, `assume`; `wasm`, `c` |
| 4 | Representation | how the values of FunctionalScript lie in words and in memory, and what the host is asked for | `l0`, `runtime`, `native`, `host` |
| 5 | Build policy | hints, what a release build assumes, budgets | fields of the tree; the pipeline's profiles |
| 6 | Source language | what an operation of JavaScript means and which function of the runtime does it | `from_fast` |

## The rule

**An aspect imports only aspects above it in the table, and nothing
above the line between 3 and 4 knows FunctionalScript.** The language
knows no discipline. A discipline knows no representation. A pass or an
emitter knows no runtime of a source language: what it needs of one
comes as a parameter or as data that the module carries. Only the
lowering and the composition of a program know all of it.

The C emitter is the model: it imports the language's core and nothing
else.

Two things look like policy in the tree and stay there. A `trap`'s mark
(`misuse`, `assumed`) changes the effect that the checker infers, so it
is meaning. The `inline` hint is one field that several passes read,
and a table beside the tree for one field costs more than the field.

## Where the rule is broken

Read with the compiler's own parser over the 93 modules of the areas
above (1001 imported names inside `fjs/ir`), six imports cross the
rule:

| From | To | Names |
| --- | --- | --- |
| `check/module.f.js` | `l0` | `hostRename`, `memory`, `ref` |
| `check/module.f.js` | `runtime/box` | `SHORT_BIGINT`, `SHORT_MOST` |
| `check/module.f.js` | `runtime/string/ir` | `fields` |
| `check/module.f.js` | `runtime/string/short` | `patterns` |
| `records/module.f.js` | `l0` | `any` |
| `wasm/module.f.js` | `inline` | `inlineHooks` |

The three imports of `runtime` go with
[declared shapes](./declared-shapes.md), step 3, and `inlineHooks` with
the [pipeline](./pass-pipeline.md), decision P3. The other two are new
here. An import graph does not show the rest, which the types and the
names show:

- **M1. The checker is five things in one file** of 126,875 bytes, under
  a limit of 131,072: the rules of types, the effect (from line 1677,
  about 530 lines), the checks of hints, the pack rule of strings and
  bigints, and the agreement of a module's imports with L0's `Ref` and
  `Memory` (lines 1481 to 1620).
- **M2. A function's ownership contract is six marks**, each added for
  one need: `own` on a parameter, `returns`, `counts`, `slot`, `root`,
  `lends`. Twelve areas read them, and `root` is named after the Heap's
  root table.
- **M3. The description of the FunctionalScript runtime's interfaces**
  (`Any`, the kinds, `Ref`, `Memory`, the host's renames) lies in
  `fjs/ir/l0`, beside the language.
- **M4. Generic code names the runtime.** `records` imports the type
  `any`; the owned check knows a slot's read as a call of
  `Memory.load64`; the WASM emitter compares an ABI with `'fjs:l0'`.
- **M5. Words of one target are in the language**: `carrier: 'i32' |
  'i64'`, `abi` (documented as the WASM module of the imports) and
  `instructions` on `SealedDef` and `Interface`, which the C emitter
  reads too.
- **M6. Brands and the encoding of literals** in the core: decided in
  declared shapes.
- **M7. `from_fast` is three things**: the lowering, the composition and
  linking of a program, and optimisations. The lowering itself imports
  `runtime/containers`.

## The five boundaries

Each was offered with alternatives; the owner took A for all five.

- **G1. The checker is a set of disciplines (M1).** The agreement of
  imports with the host moves to `check/binding` and takes the
  reference interfaces as a parameter; the effect moves to
  `check/effect` and the checks of hints to `check/hints`. Binding and
  hints have moved; the effect is still in the main file. The main
  file keeps the rules of types. No behaviour changes and a refusal's
  words stay as they are. With step 3 of declared shapes the checker
  then imports the language's core and `print` only. *Not taken*: to
  move parts out only when the file reaches its limit, which draws the
  line by size.
- **G2. One ownership contract (M2).** One field with a tagged value in
  place of the marks, and one module that answers the questions that
  passes ask of it (gives a new owner, lends, touches a slot). *Not
  taken*: six fields with a shared reader, where the next form of
  ownership is again a field of the core; the general
  [resource contracts](../../../fjs/ir/todo/resource-contracts.md),
  which is a project of its own.
- **G3. The runtime's description is not the language's (M3, M4).** The
  crossings go first and no folder moves: `records` takes the dynamic
  type as a parameter, the owned check knows a slot by the function's
  mark and not by a name, the emitter takes the literals' ABI from the
  prepared module. *Not taken now*: to move `l0`, `runtime`, `native`,
  `host` and `from_fast` to a branch of the tree of their own at once;
  it goes with the renames that already wait.
- **G4. An interface apart from its binding (M5), later.** `Interface`
  keeps types and signatures; `abi`, `instructions` and the host's
  renames go to a binding record that only emitters and `check/binding`
  read; `carrier` stays, as a word's width. It pays when a second host
  or a third target comes, so it waits for one.
- **G5. Composition apart from the lowering (M7).** The lowering stops
  importing `runtime/containers`: the interfaces and tables that it
  needs come in the `runtime` record, where declared shapes puts
  `StringRep`. `composition` and `link` stay where they are until the
  renames.

## What was verified

**The marks of ownership exclude each other.** Over every module and
interface that `runtime`, `l0` and `native` export (17 files, 405
distinct functions and signatures):

| Marks | Count |
| --- | --- |
| none | 338 |
| none, with an `own` parameter | 37 |
| `root: park` / `parked` / `unroot` | 6 / 3 / 3 |
| `slot: load` / `drop` | 3 / 2 |
| `slot: store`, with an `own` parameter | 2 |
| `slot: lend` with `lends` | 2 |
| `lends` alone | 2 |
| `returns`, with an `own` parameter | 3 |
| `counts: new` / `dup` / `drop` | 2 / 1 / 1 |

No function has two of `counts`, `slot` and `root`. The one pair that
stands together is `slot: lend` with `lends`, on both functions that
have that slot, so the first implies the second. `returns` and `slot:
store` stand only with an `own` parameter, which stays on the
parameter. So G2's tagged value has eleven cases and needs no second
part: `dup`, `drop`, `new`, four of a slot, three of a root, `lends`;
`returns` names a parameter and stays a field of its own. Modules that
only a factory with arguments makes were not read.

**A proof of the rule is feasible without matching text.** The
compiler's parser (`fjs/compiler/source`, `parse`) answers each
module's imports with their names; the table above came from it in 17
seconds for the 93 modules. A host proof can hold the table of aspects
and the list of crossings that are still allowed, and fail on a new
one. The repository forbids checks that match source text, and this
reads the parsed module.

## Order

Each step is a pull request of its own and leaves the bytes of the
seven baselines as they are.

| Step | What | Boundary | When |
| --- | --- | --- | --- |
| 1 | this note | all | done |
| 2 | probe of the boundary proof | all | done, as a script outside the tree |
| 3 | the marks exclude each other | G2 | done, above |
| 4 | `records`, the owned check and the WASM emitter stop naming the runtime | G3 | after the pending branches merge |
| 5 | binding, effect and hints leave `check/module.f.js` | G1 | after the pending branches merge; with step 3 of declared shapes |
| 6 | the boundary proof in the tree, with the crossings that are left listed | all | done: [`fjs/ir/boundaries`](../../../fjs/ir/boundaries/module.f.js) |
| 7 | one ownership contract | G2 | after step 5 and the shared walker |
| 8 | the lowering takes containers through `runtime` | G5 | done; [`link`](../../../fjs/ir/from_fast/link/module.f.js), which composes a program, still reads the sizes of arrays made whole |
| 9 | interface apart from binding | G4 | with a second host or a third target |
| 10 | the folders of FunctionalScript and of the experiments move | G3 | with the renames |

Five folders of experiments (`bridge-b1`, `ownership-b1`, `encoded-v2`,
`packed-v1`, `providers-v3`) lie in `fjs/ir` and nothing of the above
imports them; what becomes of them is asked in the cleanup review of
2026-12-23.
