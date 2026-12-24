# One pass pipeline for the IR's backends

Decided (2026-12-23: the owner picked A for each of P1–P5). The C and the
WASM backends share no code between the lowering and the emitter: each
caller writes the chain of passes by hand, and each emitter prepares the
module for emission on its own. This note describes one module that holds
the chain and one preparation step that both emitters read, the five
choices (P1–P5) with what was picked, and the order of pull requests.

Facts come from main at `cc26df33` and from the local branch `lowerspeed`
(`bec73801b7`), which holds everything not merged yet: the C backend up to
its driver (`fjs/ir/build`), the `assume` pass, and the faster lowering.
Where the two differ, the note says which one it describes.

## What a program passes through today

On `lowerspeed`, from a source file to an output:

| # | Stage | From → to | Where the order is written |
| --- | --- | --- | --- |
| 1 | read, `toFast`, the CLI's `entry` | source → FAST | `fjs/ir/build`, and again in `compiler-wasm.mjs` |
| 2 | `forOfLoops` | FAST → FAST | `lowerMade` in `fjs/ir/from_fast` |
| 3 | lowering, with its rounds for a refused unit | FAST → `Module` | `fjs/ir/from_fast` |
| 4 | twelve steps of linking: `link(l1)`, `records`, `literals`, `whole`, `rootConstants`, `linkAny`, `linkString`, `linkHeap`, `linkBrackets`, `guardLate`, `inline`, `nameHost` | `Module` → `Module` | one expression, `linkProgram`, in `fjs/ir/from_fast` |
| 5 | `lifetime` | `Module` → `Module` | every caller |
| 6 | `check` | `Module` → `Checked` | every caller |
| 7 | `assume`, in a release build | `Checked` → `Checked` | two callers of eleven |
| 8 | `inlineHooks` | `Checked` → `Checked` | inside the WASM emitter, first line of `emit`; the C emitter has none |
| 9 | preparation: literals, the data segment, the table of codes | `Checked` → facts | private to each emitter, written twice |
| 10 | emission | → WASM module, or C files | `fjs/ir/wasm`, `fjs/ir/c` |
| 11 | the budget rounds: a function whose output is too large is lowered again with half its inline limit | back to 3 | `fjs/ir/build`, and again in `compiler-wasm.mjs` |

Stages 5 to 8 are the chain this note is about. Eleven places write it:

| Caller | Target | `assume` |
| --- | --- | --- |
| `fjs/ir/build/module.f.js` | C | yes, unless `--checked` |
| `doc/sasha-gil/ir/compiler-wasm.mjs` | both | yes, behind an option |
| `doc/sasha-gil/ir/benchmark.run.mjs` | WASM | no |
| `doc/sasha-gil/ir/benchmark.c.run.mjs` | C | no |
| `doc/sasha-gil/ir/refusals.run.mjs` | WASM | no |
| `doc/sasha-gil/ir/runtime-dot-reuse.run.mjs` | WASM | no |
| `fjs/nanvm/demos/ir/lower.mjs` | WASM | no |
| `fjs/ir/wasm/testlib.mjs` | WASM | no |
| `fjs/ir/c/testlib.f.js` and the C proofs | C | no |
| `doc/sasha-gil/ir/representation-v2.mjs` | WASM | no |
| `doc/sasha-gil/ir/representation-v3.mjs` | WASM | no |

On main there are nine: `fjs/ir/build` and the C benchmark are not merged.
The last two are prototypes of the representation notes, which run
experiment modules (`fjs/ir/providers-v3` and its kin) through the same
chain; they switch with the others while they stay in the tree.

The proofs write the chain too: on the local base (`b3b240ece4`), about thirty
proof files call an emitter on `check(lifetime(m))`, or on `check(m)`
alone where the author of a runtime module wrote each `dup` and `drop`
by hand. The second kind is why the chain has a form without `lifetime`
(`ownedChainOf` below).

## What goes wrong

1. **A pass gets lost.** When the branches were merged on 2026-12-23,
   `fjs/ir/build` did not run `assume`: the pass and the driver came from
   two branches, and nothing said that a release build has that stage. Git
   showed no conflict, and every proof passed. The benchmark scripts still
   do not run it, so they measure a build that no driver makes.
2. **The targets differ where nobody chose it.** The WASM emitter copies
   each hook hinted `always` into its calls (`inlineHooks`). The C emitter
   does not, and leaves the choice to the C compiler. That may be right
   (clang does inline `dup_block` and `drop_block`), but it is a result of
   where the call was written, not a recorded choice.
3. **The preparation is written twice.** Both emitters collect the string
   literals, keep one per type and spelling, pick its form (made by the
   host, packed short, or a static block) and lay the data segment out.
   The C emitter's doc says "as the WASM emitter's are", and nothing
   checks it. The WASM one finds the first of each literal with
   `findIndex` inside `filter`, which is quadratic in the count of
   literals; the C one uses a map. The same holds for the table of the
   functions whose `code` is taken.
4. **Each emitter walks every body many times**: the WASM emitter has
   eight walks of the `inside(t).flatMap(...)` kind (literals, codes,
   imports reached, `call_ref`s and their types, block types, trap sites).
5. **The order has reasons that are written nowhere together.** `assume`
   reads marks that only a checked module has. `inlineHooks` must follow
   both `lifetime`, which writes the calls of hooks, and `check`, which
   accepts them only as calls. The preparation must follow both, since
   `assume` removes literals and `inlineHooks` copies them.
6. **The budget rounds are written twice**, with the same halving rule.

## The design

### A module that holds the chain

A new pure module, `fjs/ir/pipeline`, with no effects and no I/O. It
compiles as FunctionalScript, so the driver built through C runs the same
chain as Node does.

A **profile** says which build is wanted. It has no defaults: a caller
names a whole profile.

```ts
type Profile = {
    /** The emitter that reads the result. */
    readonly target: 'c' | 'wasm'
    /** Whether the tests that lead only to an assumed trap are removed. */
    readonly assumed: boolean
    /** Whether a hook hinted `always` is copied into its calls, or called. */
    readonly hooks: 'copy' | 'call'
}
```

The module exports the profiles that are in use by name (`cRelease`,
`cChecked`, `wasmRelease`, `wasmChecked`), so a caller picks one and
cannot leave a field out.

The chain is **data**: an ordered list of steps, each a name and a
function. Two lists, since the type changes at the checker:

```ts
type Step<T> = readonly [stage: string, run: (x: T) => Result<T, string>]

type Chain = {
    /** The steps before the checker: `lifetime`, or none. */
    readonly plain: readonly Step<Module>[]
    readonly check: readonly [stage: string, run: (m: Module) => Result<Checked, string>]
    /** The steps after it: `assume`, then the hooks, each where the profile asks. */
    readonly typed: readonly Step<Checked>[]
    readonly ready: readonly [stage: string, run: (m: Checked) => Result<Ready, string>]
}

/** The chain of a profile for a module with no `dup` and no `drop` written. */
const chainOf: (p: Profile) => Chain
/** The same with no `lifetime`, for a module whose author wrote them. */
const ownedChainOf: (p: Profile) => Chain
/** The names of a chain's stages in their order. */
const stagesOf: (c: Chain) => readonly string[]
/** The whole chain, folded: what an emitter reads, or the refusal with its stage's name apart. */
const staged: (c: Chain) => (m: Module) => Result<Ready, readonly [stage: string, reason: string]>
/** `staged` with the refusal as one text, and the two shorthands. */
const run: (c: Chain) => (m: Module) => Result<Ready, string>
const readyOf: (p: Profile) => (m: Module) => Result<Ready, string>
const ownedReadyOf: (p: Profile) => (m: Module) => Result<Ready, string>
```

A script or a proof calls `readyOf`. The driver folds the same chain
itself, with an effect around each step, so it still says each stage's
name on `stderr` and gives memory back between stages. Both read one
list, so neither can run a different chain.

The tuple form avoids a field called `name`, which the FJS compiler
refuses as a property name.

A chain is a value, so a proof that needs an odd one says so in its own
text: the proof that a module leaks without the lifetime pass runs a
chain whose checker has no owned stage.

The module's doc says why each stage stands where it does (item 5
above), and a proof pins `stagesOf` for each named profile as a literal
list. A lost
or reordered pass is then a failing proof, not a slower program.

### One preparation that both emitters read

`ready` is the last stage. It walks each body **once** and answers

```ts
type Ready = {
    /** The profile whose chain made it: an emitter refuses one of another target. */
    readonly profile: Profile
    /** The stages that made it, in their order. */
    readonly stages: readonly string[]
    /** The module after every pass of the profile. */
    readonly module: Checked
    /** Each string literal once for its type and spelling, in the order they first stand: its form, its bits or its maker, and its offset. */
    readonly literals: readonly Literal[]
    /** The bytes of the data segment, blocks eight-aligned. */
    readonly data: readonly number[]
    /** The functions whose `code` a term takes, in the module's order. */
    readonly table: readonly string[]
    /** Whether any term has a `call_ref`. */
    readonly callsRefs: boolean
}
```

It holds only what both targets need and neither decides. What one
target alone needs stays in its emitter: WASM's reached imports, its
function types and trap sites; C's symbols, heads and translation units.

Both emitters then take a `Ready` instead of a `Checked`:
`emit(ready, ...)`. A module that skipped the chain no longer has the
type an emitter accepts. The emitters keep their own options (`debug`
address checks in C; `reuse` of locals and `reasons` in WASM).

The name is `ready` since `prepare` is taken: the checker exports a
`prepare` of its own.

### What stays out for now

- **The twelve linking steps** (stage 4) stay in `fjs/ir/from_fast`.
  They run inside the lowering's rounds, because a refusal of a linking
  step is blamed on a function that is then lowered again. The lowering
  threads are editing that file now. A later step can write them as a
  named list in place, read by `stages`.
- **The FAST passes** (stage 2). The runtime thread is adding one more
  beside `forOfLoops`. Two passes do not need a list yet.
- **A check of what the typed passes write.** `assume` and `inlineHooks`
  answer a `Checked` that the checker never sees. The checker accepts a
  hook only as a call, so it would refuse the module after
  `inlineHooks`; whether it accepts every module after `assume` is not
  verified. A re-check belongs with the checker that knows nothing of
  the FJS runtime (item 5 of the architecture review), not here. Until
  then these two are the trusted steps, and the pinned lists show them.

## Choices

The owner picked A for all five on 2026-12-23.

**P1. What the first step covers.**
- A (picked): stages 5 to 9, from `lifetime` to `ready`, and all eleven
  callers. Then the budget rounds as one shared pure function.
- B: A, and the linking steps of `from_fast` moved into the pipeline now.
  Collides with the lowering work in progress.
- C: only stages 5 to 8, no shared preparation. Fixes the lost pass, keeps
  the two copies of the literal layout.

**P2. The form of the chain.**
- A (picked): data, the two lists above. The driver keeps its
  messages, and a proof can pin the order.
- B: one function, `readyOf`, and nothing else. Simpler, but the driver
  either loses its per-stage messages or keeps a chain of its own.

**P3. Hooks in the C build.**
- A (picked): record what happens today: WASM copies, C calls. The
  profile makes it visible, and trying the other one is a one-word change.
- B: C copies too. The C text grows and so does its compile time. Not
  measured; the C binary already grew from 16.5 to 21.9 MB when clang
  began to inline the drop hook.

**P4. What an emitter accepts.**
- A (picked): only a `Ready`. Every proof of an emitter goes through
  the pipeline.
- B: `emit(checked)` stays beside it for proofs of hand-written modules.
  Fewer proofs change, but the door that lost `assume` stays open.

**P5. Where the profiles of the benchmarks go.**
- A (picked): the benchmark scripts take the release profile, as the
  driver does, so that they measure what is built. Their numbers will
  shift once, and the notes that quote them say from which commit.
- B: they keep the checked profile, now by name.

## Order of pull requests

Each step keeps every output byte-identical for both targets (the proofs'
goldens, and a driver build of `fjs/ir/build/main.f.js`), except where P5
changes a benchmark's build.

1. `fjs/ir/pipeline`: the profiles, the two lists, `stages`, `readyOf`
   with a `Ready` that holds only the module and the stage names; proofs
   that pin the lists. The WASM emitter stops calling `inlineHooks`
   itself. All callers switch.
2. `Ready` gains the literals and the data segment; both emitters read
   them. The quadratic search in the WASM emitter goes.
3. `Ready` gains the table and `callsRefs`.
4. The budget rounds: one pure function that answers the next round or
   the refusal, used by `fjs/ir/build` and `compiler-wasm.mjs`.
5. Later, once the lowering branches land: the linking steps as a named
   list.

Steps 1 to 4 need `fjs/ir/build`, the C emitter's slices c3 to c8 and
`assume` on main, or they are written on the local integration branch
like the rest. They touch `fjs/ir/c/module.f.js`, which the C backend
thread is editing, so the code starts after its current probes end.

## Status of step 1 (2026-12-23)

Done on a local branch, one commit on the C backend's `hints` branch
(`e17fad07`), not pushed: the pending work it stands on is not on main.

- `fjs/ir/pipeline` as above, with proofs that pin the stages of the four
  profiles and of the chains with no `lifetime`.
- Both emitters take a `Ready` and refuse one made for the other target.
  The WASM emitter no longer calls `inlineHooks`.
- `fjs/ir/build` runs the chain's steps as stages, so a release build
  says `lifetime`, `check`, `assume`, `ready`.
- All eleven callers and about thirty proofs read the chain.
- The benchmark scripts build the release profile (P5).

Every output compared is the same bytes as before: the C and the WASM of
`fjs/ir/c/host/cli.f.js`, each as a release and as a checked build, and
the driver's build of itself (72 files). `Ready` holds the profile, the
stage names and the module; the literals and the data segment are step
2, below, and the table is step 3.

## Status of step 2 (2026-12-23)

Done as a second commit on the same local branch.

- `fjs/ir/pipeline/literals` collects a checked module's string
  literals, each once for its type and its spelling, in the order that
  they first stand: the form of each (made by its type's maker at
  start-up, short, or a block of the segment), its maker, its count of
  units and its offset, and the bytes of the data segment.
- The `ready` stage calls it, and `Ready` holds the answer as
  `literals`.
- Both emitters read it. The WASM emitter adds the index of each
  literal's global and the WASM type of each maker; the C emitter adds
  the name of each static, the C name of each maker and the address past
  its `dataBase`.
- The collection is one walk and one ordered map. Gone are the WASM
  emitter's search of all written literals for each one, its linear
  search at each `lit` term and each maker, and the second collection
  that the C emitter's `header` made.
- A string literal whose type is not sealed is now refused in both
  emitters; the WASM emitter passed over it before. The checker gives
  no such literal.

The C and the WASM of `fjs/ir/c/host/cli.f.js`, as a release and as a
checked build, through the driver and through `compiler-wasm.mjs`, are
the same bytes as before.

Both commits also stand on the tree that gathers the pending work for
merging, where the driver builds WASM too. There each target of the
driver names its two profiles, so a WASM build runs and prints `hooks`
as a stage. Steps 3 and 4 were done on that tree.

## Status of steps 3 and 4 (2026-12-23)

Done as a third and a fourth local commit, on the tree that gathers the
pending work.

- Step 3: `fjs/ir/pipeline/codes` answers the table of codes of a
  checked module: the functions whose code a term takes, in the order
  of the module's functions, the slot of each, the place of every
  function among the module's, and whether a term calls a code value.
  `Ready` holds it as `codes`, and both emitters read it. Gone are the
  two walks of the terms in the WASM emitter and the one in the C
  emitter, and the WASM emitter's search of all functions for each
  export and each entry of the table.
- Step 4: `fjs/ir/pipeline/rounds` holds what is pure in the budget
  rounds: the state of a round, what the lowering takes for it, and the
  verdict on the sizes that an emitter made, which is done, stuck at a
  function, or the next round. `fjs/ir/build` and `compiler-wasm.mjs`
  both ask it; what each says and writes between rounds stays its own.

The outputs are the same bytes as before, and with a budget too tight
for the program the driver names the same functions round after round
and stops at the same one.

## Status of step 5 (2026-12-24)

Done as a fifth local commit, on top of the typed lowering's commits,
which change the same files.

- `fjs/ir/from_fast/link/chain` holds the linking chain of a program as
  a list of twelve named steps: `link`, `records`, `literals`, `whole`,
  `rootConstants`, `any`, `string`, `heap`, `brackets`, `guardLate`,
  `inline`, `nameHost`, in the form of the pipeline's steps, with why
  each stands where it does. The chain of a module linked alone is the
  seven from `rootConstants` on, with no `guardLate`.
- The lowering folds the list in place of its two nested expressions.
  A refusal is still the step's own text, so nothing that a caller reads
  changed.
- A proof pins both orders.

The outputs are the same bytes as before, the driver's build of itself
among them. That a module linked alone has no `guardLate` was there
before; the list only shows it, and whether it should have the step is
an open question.

The plan of this note is done.
