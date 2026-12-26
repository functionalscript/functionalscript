# The UTF-8 loop with no array per code unit: tried, not taken

Decided 2026-12-25: [#4998](https://github.com/functionalscript/functionalscript/pull/4998)
is closed without a merge. `plain` in
[`fjs/text/module.f.js`](../../../fjs/text/module.f.js), the UTF-8 encoder
of a block, keeps its one loop over the code units. This note says what was
tried, what it gave, and where the cost should go instead.

## Why it was tried

The compiler built through [C](./c-backend.md) spent about 3% of its time in
`plain` (profile of 2026-12-24), and `plain` made 3.8% of all heap blocks of
a full self-build (4,848 million).

The blocks are not in the source. In one step of the loop an `if` sets
several variables (`v`, `c`, and `i` or `unpaired`), and the IR lowering
carries the variables that an `if` sets out of it in an array. So the
program makes one array per code unit only to hand two or three numbers from
a branch to what follows it.

## What was tried

The same encoder written so that no `if` sets several variables: the code
point at a unit, its size and its bytes are functions of their own, and an
inner loop gathers whole code points up to six bytes before they are shifted
into the `bigint`. The code is the diff of #4998, one commit. Its answer is
the same: compared with the old loop on 200,000 random strings, unpaired
surrogates included.

## What it gave

| Measured | Change |
| --- | --- |
| Instructions of the compiler built as C, on a small program | 0.6% fewer |
| CPU time of the compiler built as C, on the module `fjs/ir/lifetime` | none that the noise lets see |
| The loop alone in Node | 5 to 12% slower |

The full self-build was timed only together with two other changes of the
same day, 10 to 12% less CPU time for all three, so no share of that can be
given to this one.

## Why it was not taken

- The gain is small where it is one, and Node, where the compiler runs
  today, pays for it: V8 makes no array for a branch, and gets the calls and
  the second loop instead.
- It bends the source to go around the lowering. Any other loop with such a
  branch has the same cost, and would need the same rewrite.

## Where to go instead

- **The lowering.** Carry the variables that an `if` sets out of it with no
  array on the heap, as a `break` of a loop of several results gives a
  record ([#4882](https://github.com/functionalscript/functionalscript/pull/4882)).
  That removes the array in `plain` and in every other such place, with the
  source as it is. In the allocation count of 2026-12-24 all such `if`s
  together made 2.2% of the blocks of a self-build on an older tree, so by
  itself it is no large lever either. Not started.
- **An ASCII path in `plain`.** Most text that the compiler writes is ASCII.
  Estimated, not measured: 1 to 2% of the time of the compiler built as C.
  Measure it in Node too before it is proposed.

Whoever tries this loop again should time it on both hosts first: the loop
alone in Node, and the compiler built as C.
