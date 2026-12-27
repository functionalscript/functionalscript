# Containers in the IR heap

Decided (2026-12-05): the owner took option A on each of the eight
choices. Step 2 of [no-rust.md](./no-rust.md#the-order):
arrays, then objects and `join`, move from NaNVM's Rust heap into the IR
heap. Each choice below names the option the owner took (choice 9, added
after review, on the same day). The task list is [heap-containers.md](../../../fjs/ir/todo/heap-containers.md).

## Summary

| # | Choice | Chosen | Why |
| --- | --- | --- | --- |
| 1 | The heap under containers | A: the paged heap, with H4e first | the release arena never frees, so a loop that builds arrays only grows |
| 2 | How the recount sees an element | A: count every edge, then free from zero | FJS values form no cycle, so no mark stack is needed |
| 3 | Which builders go to the IR | A: by destination; an array that only feeds Functions stays in NaNVM until step 3 | a call's argument array or a closure's frame would otherwise be copied at each call |
| 4 | An IR array that crosses into NaNVM | A: the crossing copies it, as it copies a long string, and keeps the copy so `===` still holds | the same rule as [long-strings.md, choice 1](./long-strings.md#1-whether-nanvm-holds-references-into-the-ir-heap); no Rust change |
| 5 | Ownership at an element slot | A: typed slot functions on the Containers module, with a checker allowlist | the same pattern as `String.root` in [h4.md](./h4.md#ownership-safe-transfer-required) |
| 6 | Capacity and growth | A: `n` is a hint; grow by doubling | `push_all` adds an unknown number of items to a builder |
| 7 | An array's block | A: one block, which the builder grows and `seal` keeps; the builder is an owned `any` of that block, threaded through `push` (revised 2026-12-05) | `seal` copies nothing, an item read touches one block, and no record is allocated per array |
| 8 | When the default switches | A: arrays and objects behind one opt-in flag, which flips once both are in | an array inside a NaNVM object would otherwise be copied |
| 9 | NaNVM handles that the IR heap holds after a caught throw | A: the kept copy is parked in the root table, and the recount leaves NaNVM elements alone | never touches a freed handle, with no Rust change |

## Where things stand

- **Containers is all Rust.** `item`, `length`, `find`, `key`, `join`,
  both builders, `push`, `push_all`, `push_property` and `seal` are
  imports of NaNVM's `.wasm` ([l0/module.f.js](../../../fjs/ir/l0/module.f.js)).
  The builder is an `i32` handle, and a sealed container is a NaNVM
  reference.
- **The paged heap is the default.** H4b to H4d (#4288 to #4292) give
  size classes, the recount and debug tags, and H4e (#4316, #4318) roots
  the program's constants and makes paged the release default and
  `checkedPaged` the debug one; `paged: false` links the arenas
  ([heap.md](../../../fjs/ir/todo/heap.md)).
- **The recount follows no field.** It sets every count to 0, adds 1 for
  each rooted slot, and frees each block that is still at 0. That is right
  today only because an IR string holds units and no references.
- **Functions take arrays.** `make_function` owns a frame array, and
  `call` borrows an argument array. Both stay in NaNVM until step 3.
- **Kind nibble 11 is reserved** for an IR array, and 12 for an IR object
  ([long-strings.md, choice 3](./long-strings.md#3-the-box-of-a-reference-into-the-ir-heap)).

## 1. The heap under containers

Chosen: A.

| Option | For | Against |
| --- | --- | --- |
| A. Paged, with H4e first | a block is reused once it is freed; `checkedPaged`'s tags and page map catch a forged element box | H4e is one more PR before the first container PR |
| B. The arena first, paged later | the gain shows sooner | the arena never frees, so `repeat`-style loops over arrays reach the memory's limit, and the recount question (choice 2) is put off, not answered |

#4286's first draft built on the arena and measured against it. The
benchmark should compare paged containers against paged strings with
NaNVM containers. Both sides of that comparison exist once H4e is in.

## 2. How the recount sees an element

The recount must not free a string that only an array holds, and it must
free an array that only an abandoned frame held. Chosen: A.

| Option | How | For | Against |
| --- | --- | --- | --- |
| A. Count every edge, then free from zero | pass 0 sets counts to 0; the roots add 1; a walk of every block that holds references adds 1 to the block of each element that is a reference into the IR heap; pass 1 frees each block at 0, and a freed array drops its elements, which may free more | no mark stack; `free` and `drop` already cascade; FJS values are immutable, so no cycle keeps a dead block alive | each recount walks every array's slots, live or dead |
| B. Mark from the roots | trace from each root through elements with a mark stack, then free what is not marked | touches only live data | a mark stack of its own on the full meta page, and a second walk order to prove |

Each block already records its type, because `alloc` takes `t`. The walk
reads the type to tell a block with references (arrays, objects) from one
without (strings). Within a block, it counts only an element whose box is
a reference into the IR heap, of any IR kind (nibbles 9 to 13, a
function's included once step 3 moves functions). A number, a short string,
a scalar and a NaNVM reference name no IR block, so the walk passes them
by and never hands their bits to the heap.

## 3. Which builders go to the IR

Chosen: A.

| Option | For | Against |
| --- | --- | --- |
| A. By destination: the lowering keeps a NaNVM builder for an array that only becomes a `call`'s arguments or a closure's frame | `callMany`, already the slowest program, pays no copy per call; the choice is made once, in the lowering | two builders exist until step 3, and the lowering needs to know where a builder's result goes |
| B. Every builder goes to the IR | one builder | each call copies its argument array into NaNVM, and each closure copies its frame |

The lowering already makes those arrays itself, from a call's arguments
and from a closure's captures. An array written in the program, such as
`[a, b]`, goes to the IR under A, even when it is later passed to a call.
It is then copied as choice 4 says.

## 4. An IR array that crosses into NaNVM

Until step 3, an IR array can cross into NaNVM in three ways: as an
element of a call's arguments, as a value in a closure's frame, or as an
argument of a native row. Chosen: A.

| Option | For | Against |
| --- | --- | --- |
| A. The crossing copies it | the rule that long strings already follow; `linkCrossing` gains a case and NaNVM changes nothing | the copy is deep: each element crosses too, an IR string or a nested IR array included |
| B. NaNVM keeps the reference | no copy | Rust learns the IR array's layout and counts IR references, and that Rust goes again at step 7 |

**Identity across the crossing.** `===` compares arrays by identity, so a
plain copy would make `id(a) === a` false when `id` is a closure that
NaNVM calls. The crossing therefore keeps its copy: the IR array's block
holds the NaNVM copy's handle in one word, made at the first crossing and
dropped with the array. Each later crossing hands over the same NaNVM
array, and `same` of an IR array and a NaNVM array answers true where that
word holds that NaNVM array. Nested IR arrays keep their copies the same
way, and so do IR objects (nibble 12) once objects move: the same word,
the same `same` rule. Strings need no such word, since `===` compares
strings by value.

A NaNVM array that reaches the IR, such as an argument from the host,
stays a NaNVM array. `item`, `length` and `push_all` take either kind and
dispatch on the box's nibble, as String's functions do on `formOf`.

## 5. Ownership at an element slot

#4286's prototype found that the checker refuses the plain moves. A slot
read is a raw `u64` from `load64`. `Any.dup` takes only an existing owner.
A store of raw bits does not consume the value that `push` owns.
Chosen: A.

| Option | For | Against |
| --- | --- | --- |
| A. Typed slot functions on Containers | `store_owned(b, i, own v)` consumes `v` into slot `i`; `load_dup(a, i)` answers an owned `any` that the lifetime pass may seal; `release_slots(a)` drops each initialized slot once; the checker allowlists these three, as h4.md's transfer allowlists `String.root` and `unroot` | three small rules in the checker, each with a refusal proof | the rules live in the checker, not in the type system |
| B. A sealed `any` field type in the IR's records | the type system says what a slot owns | a change to the records pass and the type system, which is larger than step 2 |

## 6. Capacity and growth

`begin_array(n)` gets `n` from the lowering, and `push_all` adds the length
of an array that is known only at run time. Chosen: A.

| Option | For | Against |
| --- | --- | --- |
| A. `n` is a hint; past capacity, grow to the largest of twice the capacity, the length that the push needs, and 4 | one rule for `push` and `push_all`; moving a slot to the new block moves its owner, so a slot is never counted twice; a size check traps before the size wraps | an array can keep up to half its block unused; `seal` does not shrink it, and the size classes take up part of that |
| B. Exact capacity: the lowering sums the lengths before it builds | no unused space | a second pass over each spread, and a spread's source is read twice |

## 7. An array's block

Chosen: A. The array is one block, which the builder grows and `seal`
keeps.

| Word | What it holds |
| --- | --- |
| the heap's own header | the count, and the tag in debug |
| `+0` | the length, a `u32`, and the capacity, a `u32` |
| `+8` | one more than the root-table handle that parks the NaNVM copy after the first crossing, or 0 before it (choices 4 and 9) |
| `+16` | the slots, one 64-bit box each |

Today's block has no word at `+8`, since no copy is parked any more: the
slots start there, and the release links a dead block to the next through
its first slot.

**The builder is an owned `any`, threaded** (revised 2026-12-05, the
owner's choice A on a card). The first draft made the builder a record of
its own, because L0's `push` and `push_all` give back the very builder
they own (their signatures in
[l0/module.f.js](../../../fjs/ir/l0/module.f.js) answer the parameter
`b`). A record would need a module that defines two types, Any and
`Containers.builder`, which the checker cannot express, and it costs one
more block and one indirection per push. The lowering already uses each
`push`'s result, so the IR's container functions take and answer an owned
`any` instead, through an interface of their own whose `push` names no
`returns`:

- `begin_array(n)` answers a nibble-11 box of a new block of capacity
  `n` and length 0.
- `push(own b, own v)` answers `b` where the block has room, and a box of
  a larger block where it grows: growth moves the slots, which moves
  their owners, and frees the old block.
- `seal(own b)` answers `b` itself: the builder already is the array's
  box, so `seal` copies nothing and the sealed array is one block.

The functions live in the module that defines Any, as String's heap
functions do, so they may `unseal`. Only `length` slots are initialized,
so `release_slots` visits exactly the slots that the builder owns, and
an abandoned builder is dropped as an array is.

## 8. When the default switches

Chosen: A.

| Option | For | Against |
| --- | --- | --- |
| A. One opt-in flag, `containers: true`, for arrays and objects; it becomes the default once both are in and measured | an IR array is never stored in a new NaNVM object, so the only crossings are the ones that choice 3 keeps rare | the gain on `longArray` is not on by default until objects are done |
| B. Arrays on by default first, objects later | `longArray` gains sooner | every array stored in an object is copied, so `readFields` can get slower before it gets faster |

## 9. NaNVM references held by the IR heap after a caught throw

Chosen: A (2026-12-05). An IR array holds NaNVM handles in
two places: its elements (a NaNVM string, bigint, function or a host
array), and its kept copy from choice 4. NaNVM's `recover` frees every
handle born in the abandoned range (`mark+1..=at`, see
[h4.md, choice 3](./h4.md#3-root-table)) whatever its count, and the IR
recount then frees the IR blocks that no root holds. Two hazards follow:

- **A kept copy made during the abandoned call** on an array that
  survives (one rooted as a constant, say) names a freed handle, and the
  next crossing would hand it out.
- **An element of an abandoned IR array** may be a NaNVM handle born in
  the range, which NaNVM already freed, or one born before it, whose
  count the IR array still holds. Dropping the first is a double free;
  not dropping the second leaks a count.

| Option | How | For | Against |
| --- | --- | --- | --- |
| A. Keep the copy safe, never drop elements in the recount (chosen) | see "As built" below for the kept copy; a block that the recount frees releases its IR elements but leaves its NaNVM elements alone | no Rust change; never touches a freed handle | a NaNVM object born before the abandoned call and held only by an abandoned IR array keeps one extra count, so it is never freed: a leak after a caught throw; steps 3 and 6 end it for functions and bigints, and step 7 for strings and the host's arrays and objects |
| B. Ask NaNVM | one new Rust export answers whether a handle was born in the abandoned range; the recount drops a NaNVM element only where it was not | no leak | Rust that step 7 deletes again, and NaNVM reuses handles, so the answer needs the handle's birth stored beside it in each slot, which doubles the slot |
| C. Park each NaNVM element in the root table | the existing `park` and `recover` revoke the right ones | the rule h4.md already uses for strings | one root slot per element, and the table has about 4,000 slots in all |

**As built: the kept copy is parked.** Review found that a stamp read
only by the recount is not enough: a nested call that crosses an array
and then throws has NaNVM free the copy at once, while the IR heap
defers its recount until the outer call leaves, so the outer call could
hand out the freed handle first. The kept copy therefore goes through the
root table's `park`, whose admit ids and `recover` already revoke exactly
NaNVM's abandoned range, nested calls included
([h4.md, choice 3](./h4.md#3-root-table)). The word at `+8` holds the park
handle plus one, so that 0 means no copy yet: `park` answers
`(generation << 16) | index`, and the first one on a new heap is 0, a
valid handle. A crossing that finds a word other than 0 subtracts the one
and reads the slot through a new Heap function, `parked(h)`,
which answers the box, or 0 where `recover` revoked the slot; on 0 it
makes a new copy. `parked` answers raw bits, so the crossing does not use
them directly: a typed function of the module that defines `any`,
`kept_copy(a)`, borrows the IR array, reads `parked`, and answers an
owned `any` through Any's `dup` hook, and the checker allowlists it as
h4.md's transfer allowlists `heap.unroot`, with a refusal proof.
The first crossing stores the copy with a second typed function,
`keep_copy(a, own c)`: the crossing makes the NaNVM copy, the lifetime
pass copies its owner once (it is used twice), one owner goes to NaNVM
and `keep_copy` takes the other into the park slot as
`Heap.park(release(c))` and writes the handle at `+8`. It is a slot
function that stores, so the checker's `store` form widens to take
`Heap.park` beside `Memory.store64`, with a refusal proof; `park` holds
the owner from then on, and `unroot` or `recover` gives it up.
Dropping the array does nothing more where the word at `+8` is 0, as no
copy was made; otherwise it reads `parked(h)` first: where that answers 0, `recover`
already revoked the slot and NaNVM freed the copy, so nothing is unrooted
or dropped; otherwise it unroots the slot and drops the copy. The same
holds where the recount frees an abandoned array, so no stale handle
reaches `unroot`.
This takes one root slot for each live array or object that has crossed
into NaNVM, out of about 4,000; a program past that traps, as `park`
does today. The NaNVM elements keep the rule above.

## Order of PRs

1. **H4e**: root the program's constants; paged becomes the default.
2. **The array block and the slot functions** (choices 5 to 7), proved on
   `checkedPaged` alone: build, read, abandon, grow, release, and a
   string that outlives its array.
3. **The recount with edges** (choice 2), with a proof that a caught throw
   frees an abandoned array and keeps a string that a rooted array holds.
4. **Lowering and linking** behind `containers: true` (choices 3 and 8),
   with Any's kind, identity and lifetime hooks for nibble 11, and the
   array crossing (choice 4).
5. **Objects**: the block, `find`, `key`, `push_property`, and host
   objects at entry, with the kept copy, identity and recount rules of
   choices 4 and 9 carried over from arrays. This PR asks its own layout choice: a key list in
   insertion order, searched by `find`, or a hashed index.
6. **`join`**, then the measurement, then the default switch.

Status, 2026-12-05: all six are in (#4316 to #4342 and the default
switch). Programs build their arrays and objects in the IR heap by
default; `containers: false` keeps them in NaNVM. The measurement found
that the records pass did not split an object of the IR heap, which #4342
fixed; after it, every benchmark program runs as fast with containers in
the IR heap as without, `longArray` about 6 times faster (324 to 52 µs on
NaNVM's `.wasm`), and `longArray`'s budget is empty. `readFields` still
reads a host object through NaNVM (`find`, `item`): open question 1.
L1's own bodies still build NaNVM arrays, so an array's `toString` still
joins in NaNVM.

The import-budget proof runs at each PR. Its rows fall as calls move out
of NaNVM. The goal is an empty budget for `readFields`, and no container
rows for `longArray`.

## Open questions

1. **A host object at entry.** Decided (2026-12-07): **copy at entry**.
   `readFields` gets its object from the host as NaNVM; the loader admits
   it with Any's `ir_object` into one IR object before the export runs, so
   `find` / `item` stay on the IR path and the import budget is empty.
   Nested host objects are copied too; host arrays inside them stay
   NaNVM's for now. See [heap-containers.md](../../../fjs/ir/todo/heap-containers.md)
   follow-up.

## Sources

- [no-rust.md](./no-rust.md), the roadmap
- [h4.md](./h4.md), the paged heap and the ownership-safe transfer
- [long-strings.md](./long-strings.md), the crossing and the kind nibbles
- [crossing.md](./crossing.md), `linkCrossing`
- #4286's first draft and its slot-ownership prototype finding
