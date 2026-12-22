# Reusing heap blocks for new values

2026-12-22. Status: a count and a proposal; no compiler or runtime code
changed. **Decided by Sasha on 2026-12-22: choice 1, stop here** and reduce
allocations instead. The steps below stay as a record for a later look.

**Bottom line:** the count says this lever is small on the compiler's own
run. Of 720 million allocations of arrays, objects and closures, 53 million
(7%) could take the block of a value that died in the same function, and at
most 65 million more (9%) if a call could hand over its argument. Together
that is worth about 2% of the run time. 62% of the allocations have no dead
block of the right shape near them at all, so fewer allocations stay the
larger lever.

## The question

The backend already reuses a local for a new value once the old one is
dead. Can it do the same for a block on the heap: write the new array,
object or closure over one that nothing reads any more? This is the reuse
of Perceus and of Lean's `reset` and `reuse`
([comparison.md](./comparison.md#memory-ownership-and-reference-counting)),
which [type-system.md](./type-system.md#heap-objects-are-immutable-once-frozen)
keeps as "Later: reuse".

A local needs one fact: this function reads it no more. A heap block needs
two more, both known only when the program runs: the function holds the
only reference, and the block has the size of the new value.

## What main has today

Read from the code on main `95d5f53`.

- **`Heap.unique(b)` exists.** It answers whether a block has one owner.
  `capture` in `fjs/ir/runtime/functions` already uses it.
- **Arrays, objects and closures share one layout:** 16 bytes and then 8
  bytes a slot. An array of `n` items has `n` slots, an object of `n`
  properties `2n`, a closure of `k` captures `k + 2`. The header before a
  block holds its count, its size class and its type, so a block can change
  its kind with one store.
- **The heap gives a freed block back fast.** `free` puts a block first on
  its page's free list and `take` reads that list first.
- **A `drop` stands where the scope of its local ends, not after the last
  use.** The lifetime pass writes `let $r = body; let $d = drop(x); $r`. So
  today a dead block is freed after the new one is built.
- **A read copies.** `const [next, outcome] = pair` writes a `dup` for each
  item, and the pair still holds them until its own `drop`. While the pair
  lives, `next` has two owners.
- **Parameters are borrowed, and every lifted function is reached through
  a code value.** On main no `#f` function has a direct call. The code type
  of a function value fixes its parameters as borrowed.

## The steps

- **Step 0. Drop at the last use.** The lifetime pass moves a `drop` up to
  where its local is last read, keeping what leans on the local (a view, a
  lent item) alive. Nothing else changes. The heap then hands the freed
  block to the next allocation of its size by itself, and an item read out
  of a dead pair becomes unique in time. Steps 1 to 3 all need this.
- **Step 1. Take the block of a dead value.** A new `own` row of the Any
  module, such as `array_begin_in(own old, n)`: where `old` is a heap block
  with one owner and `n` slots, it releases the items and answers the same
  block as the builder. Otherwise it drops `old` and allocates as today.
  The pass that pairs a dying local with a later allocation of the same
  function runs after the lifetime pass. The owned-stage check needs no new
  rule, since the row is an ordinary call that takes its argument over.
- **Step 2. Leave the unchanged items alone.** For `[x[0], x[1], e]` with
  `x` dead, a row that keeps the block and stores only item 2. It removes
  the `dup` of each kept item at its read, the `drop` of each in the
  release, and the stores. Where `x` is shared it copies as today.
- **Step 3. Hand an argument over.** Today a function may not take the
  block of a parameter, because the caller drops it after the call. Since
  functions are reached through code values, this needs an answer in the
  calling convention: owned parameters for every function value, or a
  second entry to each function. Both are large.

Each step is safe by the count it reads when the program runs. A constant
and a host root each hold a reference, so their blocks are never unique.
In a debug build the reuse has to go through the Heap, so that the block's
tag advances as it does on `free` ([heap.md](./heap.md)).

## The count

**Method.** A temporary pass ran after the lifetime pass, on the compiler
built from main. Before each of the 32,013 places that begin an array, an
object or a closure in program and L1 code, it put a probe. The probe gets
the values that are dead at that place and reads their counts.

- A dead local is one with a `drop` later on the path and no other use
  after the new value's items are read.
- A dead parameter is one with no use after that point.
- A block counts as free for the function where each of its owners is such
  a dead local, or the one more owner is a dead block that the function
  read it from, as `next` above.
- A candidate goes to the first place of its slot count on a path, so one
  block is not counted twice.

The run compiled `fjs/js/tokenizer/module.f.js`, the input of the earlier
profiles of the WASM compiler. Its output was byte-identical to Node's.
The probes are measurement only and are not in the repository.

**Result,** in millions of allocations, for the run after `init`:

| | arrays | objects | closures | all | share |
| --- | ---: | ---: | ---: | ---: | ---: |
| Allocations | 383.3 | 78.3 | 258.9 | 720.4 | 100% |
| A dead block of the same kind and size, free in this function (steps 1, 2) | 41.6 | 11.7 | 0.1 | 53.4 | 7.4% |
| The same, but the one more owner is the caller, through a dead parameter (step 3, upper bound) | 36.0 | 10.7 | 18.5 | 65.1 | 9.0% |
| The same, but shared with someone else | 74.7 | 8.6 | 10.2 | 93.6 | 13.0% |
| Only a dead block of the same size and another kind | 47.4 | 3.9 | 6.9 | 58.1 | 8.1% |
| No dead block of that size | 183.6 | 43.4 | 223.2 | 450.2 | 62.5% |

- **Step 2.** The 41.6 million arrays of the second row hold 96.4 million
  items, and 36.3 million of those (38%) are the same item of the old
  block.
- **Step 3 is an upper bound.** The probe sees that the caller holds one
  reference. It does not see whether the caller still reads the value
  after the call. 67 of the 71 million are in functions reached only
  through code values.
- **Closures gain almost nothing in a function.** A closure is rarely built
  where another of its size dies.
- **The "shared" row is not reachable by reuse** as it stands. Part of it
  would move up with step 0 in the callers, where a dead pair still holds
  the block; the probe cannot tell how much.
- **The memo of the EDAG host** (`retained`, `operand`, `tail` and
  `operation` of `fjs/edag/host/memo`) makes 126 million of the
  allocations, with 13 million in the second row and 30 million in the
  third. A source change there, which another thread is doing, removes a
  part of both.

**Limits.** A rule of the probe that is too careful lowers the numbers: a
value that a call may take over is not a candidate after it. A first run
with a stricter rule for two places sharing one candidate gave 47.0 and
46.4 million for rows two and three, so the second row is between 47 and
53 million. One run, one input.

## What it is worth

The profile after M1 to M4 gives about 8 ns for `heap.take` per
allocation. With the free, the release and the builder around it, a pair
of one allocation and one free is 20 to 40 ns. So:

- steps 0 to 2 in a function: 53 million pairs, 1 to 2 s of the 173 s run,
  about 1%;
- step 3 on top: at most as much again.

The run-to-run noise on the build machine is about 5%, so a gain of this
size would show only in counts.

## Other work that touches this

- The thread on `for...of` over arrays changes the lifetime pass and the
  owned check ("a product owns"). Step 0 changes the same pass and should
  start after that work lands.
- The source change in `fjs/edag/host/memo` and a B-tree read without a
  path remove allocations that this count includes.
- "No closure for an immediate call" (P1 of the memory note) removes
  closures, which reuse does not reach.

## Choices for Sasha

1. **Stop here** and put the time into fewer allocations: the memo and
   B-tree source changes, then P1. Recommended, since the count gives
   reuse about 1%.
2. **Step 0 alone.** It is the smallest change, every later step needs it,
   and it lowers the memory a run holds. Its gain in time is not measured;
   a prototype on a branch would give counts and peak memory.
3. **Steps 0 to 2.** About 1% of the run for a new pass and two or three
   new runtime rows.
4. **Step 3 as well.** A change of the calling convention for at most 1%
   more.

My recommendation is 1, with 2 as a small experiment if you want the
number.
