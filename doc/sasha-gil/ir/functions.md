# Function values and throws in the IR heap

Proposed (2026-12-06): step 3 of [no-rust.md](./no-rust.md#the-order).
A function value that a program makes moves out of NaNVM's Rust heap into
a block of the IR heap, its call becomes a `call_indirect` into the table
that the loader already makes. A thrown value stays NaNVM's until step 7
(choice 5). The task list is
[functions-in-ir.md](../../../fjs/ir/todo/functions-in-ir.md). The owner
was away when this was written and asked for the recommended option of
each choice that is easy to change later, recorded here; each choice
names it, and every one can still change before its PR merges.

## Summary

| # | Choice | Recommended | Why |
| --- | --- | --- | --- |
| 1 | A function's block | A: kind nibble 13, one block laid out as an array's: the text and a word of the code index and length in its first two slots, then the frame | one allocation per closure and one load per capture; `release_slots`, the recount and the crossing walk it as an array's |
| 2 | The ABI of a function's code | A: keep `(self, args)`, with `args` an IR array; a positional entry is a later lever, measured | every caller and every crossing works with one entry; the lever is easy to add once the block exists |
| 3 | An IR function that crosses into NaNVM | A: the crossing makes a NaNVM function of the same code and a crossed frame, kept for identity, and `frame` reads either kind of `self` | the rule that arrays and objects follow; no Rust change, and no IR block that a NaNVM value depends on |
| 4 | The benchmark | A: a new `callLocal`, whose function the program makes, with an empty budget; `callMany` keeps NaNVM's `call` for its JavaScript function | a host function's call is the host's until step 7, so `callMany` cannot empty in this step |
| 5 | The thrown value | B: NaNVM's `throw` keeps it, crossed, until step 7; then A, the Heap keeps it | NaNVM's `recover` frees every handle born in the call, so an IR value that holds one cannot outlive it; the Heap can keep a thrown value only once no NaNVM handle is left |
| 6 | Order of PRs | A: the code operators, then the block and `call` behind a flag, then `callLocal`, then the crossing, then the switch | each PR is proved on its own, and the flag keeps `main` on NaNVM's functions until the measurement |

## Where things stand

- **A function value is NaNVM's.** The lowering lifts each function that
  a program uses as a value into code of the module, `(self, args) ->
  any`, and makes the value with `Functions.make_function(code, frame,
  length, text)` ([from_fast/module.f.js, `lift`](../../../fjs/ir/from_fast/module.f.js)).
  The frame is a NaNVM array of the captures, read by `frame(self, k)`;
  the text is always `undefined`.
- **The code already sits in the loader's table.** `codeOf(f)` is an
  `i32` index into the one `funcref` table that the loader makes (slice
  12d, [wasm/module.f.js](../../../fjs/ir/wasm/module.f.js)), and the IR
  already has `call_ref`, which the emitter writes as `call_indirect`.
  NaNVM calls that index through the adapter `.wasm`'s `invoke`.
- **A call is NaNVM's.** `Functions.call(f, args)` takes a NaNVM array of
  arguments. Containers' choice 3 keeps a NaNVM builder for an array that
  only feeds `call` or `make_function`, so a call builds its arguments in
  NaNVM even with containers in the IR heap: `callMany`'s budget is
  `begin_array`, `call`, `dup_ref`, `drop_ref`, `push` and `seal`.
- **A throw traps** (the ABI decided on 2026-11-04,
  [l0-throw-trap.md](../wasm/l0-throw-trap.md)). L0's `throw` hands the
  value to NaNVM, which keeps it; the host reads it by `has_thrown` and
  `thrown`. The Heap already brackets each call with its own `enter`,
  `leave`, `note_throw` and `recover`, and recounts from its root table
  after a caught throw ([h4.md](./h4.md)).
- **Some functions stay refused**: a function that calls itself and a
  group of functions that call each other, as values. Their frame would
  hold the function itself, a cycle that counts never free. This step
  keeps them refused.

## 1. A function's block

Chosen: A.

| Option | Layout | For | Against |
| --- | --- | --- | --- |
| A. One block (recommended) | the header below, then the frame's slots | one allocation per closure; a capture is one load at a constant offset | a function block is a kind of its own in `release` and the recount |
| B. A block that points to an IR array of the frame | code, length, text, and the frame's box | the frame reuses the array block as it is | two allocations per closure and one more load for each capture |

Option A's block, beside the array's of
[containers.md, choice 7](./containers.md#7-an-arrays-block):

| Word | What it holds |
| --- | --- |
| the heap's own header | the count, and the tag in debug |
| `+0` | the count of slots, two more than the frame's (three from the crossing PR on), as both the length and the capacity of an array's header |
| `+8` | one more than the root-table handle that parks the NaNVM copy after the first crossing, or 0 before it (choice 3) |
| `+16` | slot 0, the text, one box (`undefined` today) |
| `+24` | slot 1, the code's index in the table in the low 32 bits and the function's `length` in the next 16, a word whose top bits are 0, so it reads as a number, which nothing counts |
| `+32` | from the crossing PR on, slot 2, the index of the `cross.code.*` entry that NaNVM calls (see **Two entries** below), a word that reads as a number |
| `+32`, or `+40` from the crossing PR on | the frame's slots, one box each |

Since every slot is a box or reads as a number, `release_slots`, the
recount and its worklist walk a function's block as they walk an array's,
with no case of their own; only the test of which nibbles hold slots
learns 13. That includes
[containers.md, choice 9](./containers.md#9-nanvm-references-held-by-the-ir-heap-after-a-caught-throw):
the recount's release drops only the IR references of a block that it
frees and leaves a NaNVM reference in a frame alone, since NaNVM's own
`recover` may have freed it. A `length` past `2^16 - 1` is refused where the function is
made, as no function of FunctionalScript has that many parameters.

The code value becomes its index and back through two new operators of
the IR, `code_bits` and `code_at`, which only a module that defines a
sealed type may use, as only it may `unseal`. In WASM both are the same
`i32` and emit nothing. `call_indirect` checks only the WASM signature,
which two IR code types may share, so `code_at` makes only a type whose
code the module keeps with `code_bits`, and the module passes it only an
index that `code_bits` gave for a code of that type; an index past the
table, or of another WASM signature, traps.

The box is kind nibble 13, as
[long-strings.md, choice 3](./long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)
reserves, and Any's `kind` maps it to 8.

`make_function(code, own frame, length, own text)` keeps its L0
signature. Behind `functions: true` the lowering builds the frame, and a
call's arguments, as the program's other arrays, in the IR heap, where
today it forces both into NaNVM (containers.md, choice 3). In the IR,
`make_function` takes a frame of either heap and stores an owner of each
item in the new block; the frame itself is dropped as an owned parameter
is. A later lever can let the lowering push the captures into the
function's block directly and skip that copy.

A function that the module makes once, a function of the module as a
value, is a constant of `init`, so its block is rooted as an array
constant's is, or a recount after a caught throw would free it under the
constant.

## 2. The ABI of a function's code

Chosen: A.

| Option | For | Against |
| --- | --- | --- |
| A. Keep `(self, args)`, `args` an IR array (recommended) | one entry serves every caller, a spread, a rest parameter, NaNVM's `invoke` and the crossing of choice 3; the lowering's `lowerClosure` does not change | each call allocates its arguments array, one block, and frees it |
| B. A positional entry now: `(self, a0, …, an-1)` beside the array entry, used where a call's count of arguments equals the function's `length` | no allocation on the common call | two entries for each closure, a type of `call_indirect` for each count, and a check of `length` at each call, all before the block is measured |
| C. Only positional | the fastest call | a spread, a rest parameter, and NaNVM's `invoke` each need an adapter |

With A, an array that feeds `call` is an IR array where the callee is
an IR function, so containers' choice 3 ends for calls (choice 3 below
covers a callee of NaNVM's). Option B stays the first lever after the
switch: it is a change of the lowering and of the block's code word
only, and `callLocal` (choice 4) measures it.

## 3. An IR function that crosses into NaNVM

A function crosses where a program hands it to NaNVM: as an export's
result, an item of a NaNVM array, or an argument of a NaNVM function.

Chosen: A.

| Option | For | Against |
| --- | --- | --- |
| A. The crossing makes `make_function` of NaNVM with the same code index, the frame crossed item by item, the same `length` and text; the block keeps the copy, as an array's does (recommended) | the rule of [containers.md, choice 4](./containers.md#4-an-ir-array-that-crosses-into-nanvm), and the code needs no adapter of its own: the loader's table already holds it, and NaNVM's `invoke` already calls `(self, args)` | `frame(self, k)` and the code's reads of `args` must accept a NaNVM `self` and a NaNVM array, a dispatch on the nibble at each read |
| B. A NaNVM function whose code is a trampoline into the IR block, which it reaches through a parked handle | no copy of the frame | the IR block must live as long as NaNVM's function, which the IR heap cannot see: a dangling handle once the last IR owner drops |

**Two entries.** The lowered code answers an IR value, which NaNVM
cannot read, so `linkCrossing` wraps the code that NaNVM calls in a
`cross.code.f` entry that crosses its result. An IR caller must not pay
for that copy, so the IR block keeps the code's own entry for `call_ref`,
and the crossing hands NaNVM the wrapped one. `make_function` keeps its
four-parameter L0 signature, so the crossing PR adds Any's own maker
`make_crossable(code, entry, frame, length, text)`: where it wraps a
code, `linkCrossing` rewrites that code's `make_function` call into a
call of `make_crossable` with the code and its `cross.code.*` wrapper,
and the block keeps the wrapper's index in one more word before the
frame. Until that PR a function of the IR heap
does not cross at all, so no code is wrapped where function values are
the IR heap's, and a crossing traps as misuse.

**The kept copy is released.** The last drop of a function's block gives
up its kept NaNVM copy before its slots, through the same `release_copy`
then `release_slots` that an array's last drop runs, and as there,
`release_copy` skips a copy whose root a `recover` already revoked. So a
crossed function holds no root of the table after its last owner drops.

With A, `frame(self, k)` reads slot `k` of the block for nibble 13 and
calls NaNVM's `frame` otherwise, as Containers' `item` already does for
its two kinds of array. A function that enters from NaNVM, a host
function or a copy made by this crossing, stays NaNVM's: `call`
dispatches on the callee's nibble, `call_ref` of the code index for 13,
and the host's `call` for any other. Since no-Rust step 7b1 the host
borrows the IR array of the arguments and reads it through the exports
`any.length` and `any.host_item`; the arguments are no longer crossed.

## 4. The benchmark

`callMany(f, n)` calls `f`, a JavaScript function that the host passes.
Its call is the host's whatever the IR does, so its budget keeps
NaNVM's `call` (and the crossing of its arguments) until step 7 turns
that into a host import of its own.

Chosen: A.

| Option | For | Against |
| --- | --- | --- |
| A. Add `callLocal(n)`, the same loop over a function that the program makes, with an empty budget; keep `callMany` (recommended) | measures the IR's own call against JavaScript's, and keeps `callMany`'s history comparable | one more program in the benchmark's tables |
| B. Change `callMany` to make its own function | one program | its timings before and after measure different programs |

## 5. The thrown value

Chosen: B until step 7, then A.

Since no-Rust step 7b3 (host-boundary-inventory.md, D6), A: where Any
holds function values, the Heap keeps the thrown value as its pending
throw, and a host takes it through `heap.has_thrown`,
`heap.take_thrown` and `any.host_value` before it calls `recover`. A
host takes it before NaNVM's `recover`, so no NaNVM handle that the
value holds outlives the call.

| Option | For | Against |
| --- | --- | --- |
| A. The Heap keeps it: `throw(own v)` roots `v` in a slot of the root table that the Heap reserves for it, sets a pending flag beside it, and traps; the host asks `heap.has_thrown()`, since any value, `undefined` too, may be thrown and a misuse trap throws none, then takes the value with `heap.take_thrown()`, which answers it (crossed, as an export's result is) and clears both | the recount sees the thrown value as a root, so a caught throw keeps it and frees the rest; NaNVM's `throw`, `has_thrown` and `thrown` leave the budget | unsafe while NaNVM objects live: NaNVM's `recover` frees every handle born since `enter` (`abi.rs`, `recover`), so a thrown IR container or function that holds one would keep it dangling, and a crossing taken before `recover` makes handles that it frees too; both hosts change how they read a throw |
| B. Keep NaNVM's `throw`, crossing the value into NaNVM first, until step 7 retires NaNVM's objects, then A (recommended) | safe today: the crossed value is NaNVM's own, which `recover` keeps; no host change | the budget keeps `throw`, `has_thrown` and `thrown` until step 7, and an IR value that is thrown is copied |

The trap itself stays: WASM exceptions are an experiment of their own
([recover-by-exceptions.md](../../../fjs/ir/todo/recover-by-exceptions.md)).
The brackets of a call move nowhere in this step: the Heap's `enter`,
`leave` and `recover` already bracket the IR heap, and NaNVM's stay
while any NaNVM object does, until step 7.

## 6. Order of PRs

Chosen: A.

1. **`code_bits` and `code_at`** in the IR, its checker, passes and
   emitter, with nothing that uses them yet.
2. **The block, behind `functions: true`.** `make_function`, `frame`,
   `text` and `length` for nibble 13 in the module that defines Any, as
   Containers' functions are; Any's `kind`, identity and lifetime hooks
   learn nibble 13; `release` and the recount learn its edges; a
   function constant is rooted. The lowering builds frames and arguments
   in the IR heap. With it, `call`: the dispatch on the callee's nibble
   and `call_ref` for an IR function. A host proof makes, reads, calls
   and drops closures, and `live` ends empty.
3. **`callLocal`** in the benchmark, with its budget.
4. **The crossing** of choice 3, with `===` kept across it, and a proof
   that a function returned to the host is callable there.
5. **Measure and switch the default**, as containers did in #4343.
6. **Later, the positional entry** of choice 2, measured on `callLocal`.

The thrown value moves into the Heap (choice 5, option A) with step 7.

Status, 2026-12-06: steps 1 to 5 are in (#4347, #4348, #4349, #4351 and
the default switch). Programs make their function values in the IR heap
by default; `functions: false` kept them NaNVM's (removed 2026-12-13,
S2 of [after-step-7.md](./after-step-7.md)). With the crossing in,
`callLocal` runs 10.7× faster on NaNVM's `.wasm` (877 to 82 µs) and its
import budget is empty; every other benchmark program moves only by
noise ([benchmark.md](./benchmark.md#function-values-in-the-ir-heap)).
`callMany` still calls the host's function through NaNVM's `call`, which
stays until step 7.

## Open questions

1. A function that calls itself, and a group of them, as values: their
   frame would hold themselves. A slot that the block reads as `self`
   instead of a count would break the cycle for a function that calls
   itself; a group needs more. Not in this step.
2. Decided: a function's `text` stays `undefined`. L1's `toString` answers
   one constant, `function () { [native code] }`, for every function, as the
   [function-source exception](../../../spec/principles/README.md#function-source-representation-exception)
   says of WebAssembly and C.

## Sources

- [no-rust.md](./no-rust.md), the roadmap and the import budget
- [containers.md](./containers.md), the array block, the crossing that
  keeps its copy, and the dispatch between IR and NaNVM arrays
- [long-strings.md](./long-strings.md), the kind nibbles
- [h4.md](./h4.md), the root table and the recount
- [l0-design.md §12 and §13](../wasm/l0-design.md#12-functions-a-code-index-a-frame-a-length-and-a-text),
  L0's functions and throws
