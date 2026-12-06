# A runtime with no Rust: what is left, and in what order

2026-12-04. Proposed: the order below is a recommendation for the owner to
pick from, not a decision. The inventory and the
[import budget](../../../fjs/ir/benchmark/proof.mjs) are facts of `main` at
`842140a`. Task: [`fjs/ir/todo/no-rust.md`](../../../fjs/ir/todo/no-rust.md).

## Summary

- **The goal is set; a roadmap was missing.** The owner chose a runtime
  written in the IR itself on 2026-11-21
  ([runtime-in-ir.md](./runtime-in-ir.md)). The steps toward it were spread
  over [heap.md, order of work](./heap.md#order-of-work) step 5,
  [long-strings.md, What ends with NaNVM](./long-strings.md#what-ends-with-nanvm),
  [`fjs/ir/todo/heap.md`](../../../fjs/ir/todo/heap.md) and the Collatz
  task of #4241. This note puts them in one list.
- **Done in the IR:** Any (numbers, booleans, `undefined`, `null`), short
  strings, long strings in the IR heap, the bump arenas, and H4a's roots.
  Numeric loops and string-only loops call nothing of NaNVM's while
  they run.
- **Still Rust:** every container, function value and bigint, every string
  literal, eighteen native rows of L1, the counts of NaNVM's references,
  the host's brackets around a call, and the memory itself.
- **The import budget makes the distance measurable.** A host proof runs
  the benchmark programs on the counting host, records which functions of
  NaNVM each one calls, and refuses both a new call and a budget entry
  that is no longer called, so the budget only shrinks, and each step below
  shows in it.
- **Recommended order:** the paged heap (H4b–H4d), containers, function
  values and throws, literals, number rows, bigints, then NaNVM retired.
  The Collatz milestone is postponed by the owner's word (2026-12-04).

## The goal

A program emitted from the IR runs with no NaNVM: its loader instantiates
it on a memory, a table and a JavaScript host of a few functions (the
brackets of a call and a trap's text), and no `.wasm` built from Rust. The
import budget of every benchmark program is empty, and so is the budget
of the module's start-up.

NaNVM itself is not removed by this goal. It stays a VM of its own, and it
may stay a second host in tests, where a difference from it is a bug in
one of the two.

## What a program still takes from Rust

Each row is a group of NaNVM's imports that a linked program may call, as
[`fjs/ir/l0`](../../../fjs/ir/l0/module.f.js) and
[`fjs/ir/native`](../../../fjs/ir/native/module.f.js) declare them, and the
step below that removes it.

| Group | Imports | Why it is still NaNVM's | Step |
| --- | --- | --- | --- |
| Containers | `item`, `find`, `key`, `length`, `join`, `begin_array`, `begin_object`, `push`, `push_all`, `push_property`, `seal` | arrays and objects live in NaNVM; after step 2, `begin_array`, `push` and `seal` copy the IR arguments of a host function, as `callMany`'s, into NaNVM's array for its `call` | 2, and 7 for that copy |
| Functions | `make_function`, `call`, `frame`, `text`, `length`, and the adapter's `invoke`, which every NaNVM function's code index goes through | a function that the host passes, as `callMany`'s, and the copy of an IR function that crosses into NaNVM are NaNVM objects; step 3 takes a program's own functions off them, so `callLocal` calls none | 7 |
| A throw | `throw`, and the host's `has_thrown` and `thrown` | the thrown value is NaNVM's: NaNVM's `recover` frees every handle born in the call, so the Heap can keep a thrown value only once no NaNVM handle is left | 7 |
| The brackets of a call | the host's `enter`, `leave`, `recover` | NaNVM's objects need its own recovery while any is live | 7 |
| Literals | `make_string` (`Units`), and String's functions on a NaNVM string | the start function builds every string literal in NaNVM; a long IR string that crosses into a container is copied there too | 4 |
| Number rows | `numberRemainder`, `numberShiftRight`, `numberAnd`, `numberToString`, `stringToNumber` | written in Rust in slice 12c; #4242 and #4281 take the small-integer cases into the IR | 5 |
| BigInt | `bigintAdd` and the other eleven bigint rows, and BigInt's `length` | bigints live in NaNVM | 6 |
| Ref | `dup_ref`, `drop_ref`, `same_ref`, `kind_ref` | the counts of every NaNVM reference above | 7 |
| The host | `memory`, `reserve`, `trap_text_length`, `trap_text_into` | NaNVM's `.wasm` owns the memory and keeps a misuse's text | 7 |

The crossing of [crossing.md](./crossing.md), which copies a long IR string
into NaNVM wherever it meets one of these imports, goes with the last of
them, and so do the kind nibbles 9 to 13 of
[long-strings.md, choice 3](./long-strings.md#3-the-box-of-a-reference-into-the-ir-heap).

## The import budget

[`fjs/ir/benchmark/proof.mjs`](../../../fjs/ir/benchmark/proof.mjs) lowers
the [benchmark programs](../../../fjs/ir/benchmark/programs.f.js) as
[benchmark.md](./benchmark.md) does, links them as a program is linked by
default (Any and String in the IR, the release paged heap, short strings of
emit B), and runs each on the counting host, whose imports carry NaNVM's
names. It records the imports called while the module starts and those a
call of each program makes, and compares both with a budget written in the
proof. A call outside the budget fails, and so does a budget entry that
the program no longer calls, so the change that removes a call also
removes it from the budget.

The budget on `main` at `842140a`:

| Program | Calls of NaNVM |
| --- | --- |
| (start-up) | `make_string` |
| `sumTo`, `sumToAny`, `fib`, `shortOps`, `repeat` | none |
| `readFields` | `find`, `item` |
| `callMany` | `begin_array`, `call`, `dup_ref`, `drop_ref`, `push`, `seal` |
| `longArray` | `begin_array`, `begin_object`, `concat`, `dup_ref`, `drop_ref`, `find`, `item`, `length`, `make_string`, `push`, `push_all`, `push_property`, `seal` |
| `bigSum` | `dup_ref`, `drop_ref`, `bigintAdd`, `bigintLess`, `bigintMultiply`, `bigintSubtract` |

It records names, not counts: a count changes with every lowering lever,
and the timings in benchmark.md already show the cost. It records what a
program calls, not what it imports: the emitter imports every function of
each interface today, whether a program reaches it or not, so a static
check waits for the emitter to import only what is reached (a candidate in
[Later](#later)).

## The order

Each step is a stack of PRs that keeps every proof green and shrinks the
budget. The order puts the heap that every later kind needs first, then
the kinds by how much of the benchmark's time they hold
([benchmark.md, After H3d](./benchmark.md#after-h3d-linked-ir-heap)).

1. **H4b–H4d: the paged heap, the recount and the debug tags**, as
   [h4.md](./h4.md) decides them. The release arena never frees, so a
   program that builds containers in a loop would only grow; size classes
   reuse blocks, and the recount makes a caught throw safe once they do.
   #4240, a draft of H4b, was closed unmerged. Budget: no change.
2. **Containers in the IR heap**, arrays first (the builder, `item`,
   `length`), then objects (`find`, `key`) and `join`. `readFields` runs
   180× JavaScript and `longArray` 95×, mostly in container calls and the
   counts of NaNVM references; it also ends the copy of a long IR string
   into a NaNVM array. Budget: `readFields` empty, `longArray` loses its
   container rows.
3. **Function values in the IR**: a closure's frame and text in the IR
   heap, and a call through `call_indirect` into the table the loader
   already makes (12d), with no adapter; NaNVM's brackets of a call and
   its `throw` stay until step 7
   ([functions.md, choice 5](./functions.md#5-the-thrown-value)). `callMany` is
   the slowest program, at 507× JavaScript, but its function is the
   host's, whose call stays the host's until step 7, so the step adds
   `callLocal`, whose function the program makes. Budget: `callLocal`
   empty; `callMany` keeps `call`, the `Ref` rows (`dup_ref`, `drop_ref`)
   of its function, which stays a NaNVM reference, and the container rows
   (`begin_array`, `push`, `seal`) that copy its IR arguments into NaNVM's
   array for that call, all until step 7. Design: [functions.md](./functions.md).
4. **Literals in the IR**: a short literal is a short box, and a long one a
   static block of the data segment, under the `s` bit that
   [runtime-in-ir.md](./runtime-in-ir.md#open-questions) keeps unused.
   No counts and no work at start-up. Budget: start-up empty.
5. **Number rows in the IR**: the general cases of `%`, `>>` and `&` (an
   exact remainder of floats needs a loop of its own, not
   `a - trunc(a / b) * b`), then `numberToString`, whose shortest
   round-trip digits are the largest single piece of this list, and
   `stringToNumber`.
6. **BigInt in the IR**: short bigints in the box (tag bit 0, as
   runtime-in-ir.md's `kind` table reserves), then long ones as limbs in
   the IR heap, with the eleven arithmetic rows. `bigSum` runs 247×
   JavaScript. Budget: `bigSum` empty. Design: [bigint.md](./bigint.md).
7. **NaNVM retired from programs**: with no NaNVM object left, Ref, the
   crossing and nibbles 9 to 13 go, the Heap keeps a thrown value
   ([functions.md, choice 5](./functions.md#5-the-thrown-value), option A), and a loader written in JavaScript
   makes the memory and the table and keeps a trap's text, which also
   closes [one loader](../../../fjs/ir/l0/host/todo/one-loader.md). The
   proofs that run on NaNVM's `.wasm` today keep running on it as a second
   host.

Steps 4 and 5 are small and independent of 1 to 3, so either can go
earlier where a free hand wants a short task.

### The Collatz milestone, postponed

The perf demo's Collatz program (#4241) is close to running with no Rust:
with #4242, a run calls only `numberToString` three times, `concat` six
times and the counts of NaNVM strings, all because its literals are NaNVM
strings. Steps 4 and the integer case of 5, an emitter that imports only
what a program reaches, and the loader of step 7 would finish it, in about
six to eight PRs. The owner postponed it on 2026-12-04, since it touches
none of the programs that are slow today.

## Later

- **Import only what is reached.** The emitter would import a function of
  an interface only where the program calls it, so the budget can be read
  from the module's import section as well as from a run.
- **Programs outside the benchmark.** The perf demos (Collatz and sort) and
  the L1 parity programs could join the budget once a run of each on the
  counting host is fast enough for a proof; sort is not today.

## Open questions

1. **The order of steps 1 and 2.** Containers could move onto the release
   arena first, to measure the gain sooner, with H4 after. This note keeps
   H4 first, because a program that builds containers in a loop on an arena
   that never frees may reach the memory's limit.
2. **NaNVM as a second host.** Should the proofs keep running on NaNVM's
   `.wasm` after step 7, as a differential check, or should that run end
   with the step?
