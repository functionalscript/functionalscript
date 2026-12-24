# Fast `for…of` over arrays in the IR

Decided (2026-12-21, Sasha): F1 A, then F2 A step by step, with F4's
proofs along the way; F3 is postponed (see [Decision](#decision)). On 2026-12-20 the IR-to-WASM route
was about 4× slower than FAST-to-Rust on `for…of` over an array
([Rust vs IR report](https://claude.ai/artifact/5XhH7eMknSWSZhcfFUeKn1),
benchmark `forOf2`). This note says where that time goes, gives four
choices with a recommendation for each, and an order of PRs. Nothing is
implemented.

Facts come from main at `17b18a1`, Node 26.15.1, a 4 vCPU cloud VM. Times
are medians of up to 15 runs; single runs on this VM vary by about 20%.

## Summary

- **A source `for…of` reaches the IR as the EDAG's `tryFold` node**, which
  the lowering turns into a call of L1's `tryFold`. Each item then costs two
  calls through function values, four heap arrays and two reads by string
  key. That is about 400 ns per item.
- **The same loop as an IR `loop` costs about 25 ns per item**, 15× faster,
  and about 4× faster than Rust's native `tryFold` measured on 2026-12-20.
- **The compiler already knows how to turn the fold back into a loop.** The
  source writer's `_sourceLoops` and `_sourceForOf`
  ([`fjs/edag/to_fast/source`](../../../fjs/edag/to_fast/source/for_of/module.f.js))
  do that. Run on the FAST that the IR receives, they take `forOf` from
  192 ms to 12.3 ms with the same answer. They refuse `forOf2`, for a reason
  that is a rule of the source writer and need not hold for the IR (see
  [F2](#f2-which-loops-are-recovered)).
- **Recommended:** recover the loop inside the IR's lowering by reusing that
  code (F1 A), widen what it admits in steps (F2 A), and make L1's fallback
  `tryFold` cheaper for the folds that stay (F3 A).

## Decision

Sasha, 2026-12-21: recover the loop first (F1 A), then widen the recovery
(F2 A: non-inert initial values, then `break` and `return`), each a PR with
its proofs. F3 is not done first: once most folds are loops, a faster L1
`tryFold` matters only for the ones left. After F2, count the compiler's
folds that still reach L1's `tryFold`; if almost none do, F3 is dropped.

On main at `17b18a1`, the compiler (`fjs/stable.f.js`) has 107 `tryFold`
nodes in its FAST. The recovery as it is today turns 59 of them into
loops and leaves 48, in about 9 s over the 5 MB FAST (4 passes, each
linear in the tree).

## Measurement

`forOf2` sums a 1,000-item array 500 times, so 500,000 items. The variable
`t` starts at `s.i`, which matters below.

| Variant | ms | ns per item |
| --- | --- | --- |
| JavaScript (V8) | 0.8 | 1.6 |
| IR, main (`tryFold`) | 200 | 400 |
| IR, main + M4 (#4851, args one by one) | 145–165 | 300 |
| IR, main + L1 fold reads by index (F3 experiment) | 130–143 | 270 |
| IR, the same loop written as `while` over an index (`forOfIdx`) | 13.4 | 27 |
| Rust → wasm32, 2026-12-20 | 59.6 | 120 |
| Rust native, 2026-12-20 | 44.7 | 90 |

`forOf` (the same loop with `t` starting at 0), compiled with `n = 500`:

| Variant | ms |
| --- | --- |
| IR, main | 192–203 |
| IR, main + `_sourceLoops` and `_sourceForOf` before lowering | 12.3–13.4 |

M2B (#4848) made no difference on `forOf2`.

### Reproducing

The programs are short enough to give here. `forOf2`, of which `main(500)`
was timed:

```js
/** @type {(n: number) => readonly number[]} */
const range = n => n === 0 ? [] : n === 1 ? [0] : [...range(n >> 1), ...range(n - (n >> 1)).map(x => x + (n >> 1))]
/** @type {(n: number) => number} */
const main = n => {
    const a = range(1000)
    let s = { i: 0, acc: 0 }
    while (s.i < n) {
        let t = s.i
        for (const x of a) { t = t + x }
        s = { i: s.i + 1, acc: (s.acc + t) % 1_000_000 }
    }
    return s.acc
}
export default main
```

`forOf` is the same with `let t = 0`. `forOfIdx` replaces the `for…of` by
`let j = 0; while (j < a.length) { t = t + a[Number(j)]; j = j + 1 }`.
Each is lowered as [compiler-wasm.mjs](./compiler-wasm.mjs) lowers a
program (resolve, `toFast`, `lowerMade` with D1, lifetime, check, emit),
with an entry `export const main = f` around the default export, and run
on the JavaScript host (`loadProgram(contractFactory())`); the time is the
median of up to 15 calls after the first. The recovery experiment is the
change of F1 itself: `lowerMade` given `_sourceForOf(fast)` in place of
`fast`. The harness that timed and profiled them (a V8 `--cpu-prof`
summed by function) is not published: it is a few lines over those calls.

### Where the time goes

The compiler turns `for (const x of a) { t = t + x }` into a fold. In FAST
it is three functions and a `tryFold`:

- a body `(active, x, state) => active ? [false, [state[0] + x]] : [true, [state[0]]]`,
- `step = (x, s) => body(true, x, s)` and `complete = s => body(false, undefined, s)[1]`,
- `tryFold(step, complete, a instanceof Array ? a : [...a], [t])`.

L1's `tryFold`
([`hooks`](../../../fjs/wasm/runtime/l1/hooks/module.f.js)) calls `step`
through `call`, then reads the answer by `get(iteration, '1')` and
`get(iteration, '0')`. A V8 profile of `forOf2` on main:

| Share | Functions | What it is |
| --- | --- | --- |
| 22% | `l1.get`, `l1.stringIndex`, `string.length` | reading the answer by the string keys `'0'` and `'1'` |
| 25% | `array_push`, `array_begin`, `heap.take/small/free/free_small`, `release_items/slots` | four arrays per item: two argument arrays, the pair and the state |
| 11% | `any.call`, `#f4`, `#f5`, `any.frame` | the two calls through function values |
| 10% | `any.kind` | kind checks on every generic operation |
| 8% | `l1.tryFold` | its own loop |

The index loop pays none of the first three rows: the state `t` is a loop
parameter, the item is `any.item` of the array, and nothing is allocated.

## F1: where the loop is recovered

**A (recommended). In the IR's lowering, reusing the source writer's
recovery.** `lowerMade` runs `_sourceLoops` and then `_sourceForOf` on the
FAST it gets, before D1 and the rest. Every route that lowers FAST to IR
calls `lowerMade` (the compiler-through-WASM script, the benchmark tools,
`runtime-dot-reuse`), so one place covers all of them. Other backends do
not change. The recovered loop is an ordinary FAST `loop` with a cursor,
`items.length` and `items[Number(cursor)]`, which the IR already lowers.
The source writer's code is shared, not copied, so a fix in one helps both.
Cost: that code was written for source output, and its rules are stricter
than the IR needs (F2).

**B. In the common FAST normalization (`toFast`), for every backend.**
JavaScript output, Rust and the IR would all get the loop. This changes
the Rust backend's output, whose native `tryFold` is already fast, and the
code is Sergey's area. More reach, more review, and a risk to the Rust
numbers that we have not measured.

**C. In the IR's lowering of the `tryFold` node itself.** Where `step` and
`complete` are the canonical adapters of one body function, the lowering
writes an IR loop directly. No FAST rewrite, but the recognition is written
a second time, over the same shapes that `fold.f.js` already reads.

## F2: which loops are recovered

`_sourceForOf` refuses `forOf2` at one rule
([`folded`](../../../fjs/edag/to_fast/source/for_of/module.f.js)): the
variables' initial values must be inert (a literal or a binding), because
a source `for…of` writes them before it enters the iterable. `t = s.i` is
a property read, so the fold stays. It also leaves a fold alone where the
loop body ends in `return` or `break` (the step's `[true, x]` arm), and
where a callback is read anywhere else.

**A (recommended). In steps.** First the loops it admits today, as in the
`forOf` experiment. Then, each its own PR with its own witnesses: (1) bind
initial values that are not inert to new definitions before the fold, which
keeps the order of evaluation and admits `forOf2`; (2) a `[true, x]` arm as
a `break` of the loop with `x`, which admits `break` and `return` inside the
loop. Before (1) and (2), count how many of the compiler's own `tryFold`
nodes each step recovers (`fjs` has about 160 source `for…of`), so we know
what each step is worth.

**B. All of it in one PR.** Faster to the end state, much harder to review,
and a wrong case is harder to find.

## F3: the folds that stay

Folds that are not recovered (a callback used twice, shapes F2 leaves out,
a fold the user wrote by hand in the canonical text) still go through L1's
`tryFold`.

**A (recommended). A cheaper L1 `tryFold`, as its own small PR.** Read the
step's answer by index where it is an array (`item(iteration, 0)` and
`item(iteration, 1)`), and keep `get` for any other value, since JavaScript
indexes a string too. The experiment (index reads with no fallback) took
`forOf2` from 200 to 130–143 ms. M4 removes the argument arrays of `step`
on top of that. Together the fallback should come close to Rust's 120 ns
per item; to be measured after M4 merges.

**B. Leave L1 as it is**, and rely on F1 and F2 only.

## F4: how it is proven

**A (recommended).** For each PR: the parity and random host proofs get
`for…of` programs over arrays, strings (code points), a value that is
neither (JavaScript's `TypeError`), nested loops, `break`, `return` and a
callback read twice; each runs against JavaScript as today. A proof checks
that the recovered FAST has no `tryFold` where it should not, and keeps one
where it must. `benchmark.md` gets `forOf`, `forOf2` and `forOfIdx` rows.

## Order of PRs

As decided:

1. F1: `lowerMade` runs the existing recovery; proofs.
2. F2 (1): non-inert initial values.
3. F2 (2): `break` and `return`.
4. Count the folds left in the compiler; F3 only if enough remain.
5. Measure the compiler-through-WASM run before and after.

## Results so far

F2 (2) is a separate pass for loops that need not be source,
[`exits.f.js`](../../../fjs/edag/to_fast/source/for_of/exits.f.js), which
`forOfLoops` tries where `folded` refuses. Each end of a round of the
shared step either continues with the next state or breaks with what the
fold would answer, so the loop has one result, the fold's answer, and the
code after it reads that answer as before.

| Step | Folds left in the compiler (`fjs/stable.f.js`, FAST walk) |
|---|---|
| none | 107 |
| F1 (#4883) | 48 |
| F2 (1) (#4884) | 45 |
| F2 (2) (#4895) | 18 |
| hoisting | 12, of which 6 are source `for…of` |

Of the 18 left after F2, 12 were not the first work of their statement
(inside an object literal, a spread, or an argument after another one),
and 6 have a step whose body is itself a loop. A walk of the FAST also
counts EDAG data that names `tryFold`, and 6 of the 18 were that.

The next step, which Sasha agreed to (2026-12-22), names such a fold
before its statement,
[`hoist.f.js`](../../../fjs/edag/to_fast/source/for_of/hoist.f.js): each
operand the statement makes before the fold is defined first, in order,
then the fold, so the work happens in the same order and the fold is the
first work of a definition. A step that can fail between operands keeps
the fold where it is: a spread into an array or into arguments, a computed
key, and the member read of a method whose arguments hold the fold. All
the source folds of that kind in the compiler are recovered now; the 6
left have a step whose body is a loop.

| Program (n = 500, 1,000 items, Node 26) | Before | After |
|---|---|---|
| `forOf` (F1) | 192 ms | 11 ms |
| `forOf2` (F2 (1)) | 200 ms | 11–13 ms |
| `forOf2` with `if (x > 5000) { return -1 } if (x < 0) { break }` (F2 (2)) | 208 ms | 16 ms |

With 6 source folds left, F3 is worth little, and Sasha dropped it
(2026-12-22).

## What is left after this

The recovered loop still costs about 25 ns per item against V8's 1.6: each
`t + x` is L1's `add` over values of `any` with a kind check, `a.length` is
read every round, and each item is duplicated and dropped. Those belong to
the scalars and D1 track, not to this note. Hoisting work that does not
change between calls (Cursor's design in #4819) is a separate cause of the
`forOf` gap against Rust.
