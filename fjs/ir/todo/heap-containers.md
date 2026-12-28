# Containers in the IR heap

**Priority:** P1
**Status:** done — kept as the record; cited by
  [no-rust.md](../../../doc/sasha-gil/ir/no-rust.md) and
  [containers.md](../../../doc/sasha-gil/ir/containers.md) for the order of
  its steps and the design of copy at entry. The list under "Later" is not
  scheduled.

Step 2 of [the no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md#the-order),
which the owner picked on 2026-12-04. The design and its eight choices are
in [containers.md](../../../doc/sasha-gil/ir/containers.md). The owner
took option A on each choice on 2026-12-05, and the tasks below follow
those options.

### Tasks

- [x] **H4e first** (#4316, #4318): root the program's constants, then make `paged` the
  release default and `checkedPaged` the debug default
  ([heap.md](./heap.md)). Containers build on the paged heap, not on the
  arena (choice 1).
- [x] **The array block and its slot functions** (#4323) (choices 5 to 7): the
  builder is the owned `any` of the array's block itself, threaded
  through `push`, which answers a box of a larger block after growth, and
  `seal` answers it as it is (choice 7, revised 2026-12-05). The block
  holds the length and capacity at `+0`, the park handle plus one (0: none) of the NaNVM
  copy at `+8`, and 64-bit slots from `+16` (that word is gone since, and the slots start at `+8`). `store_owned`, `load_dup` and
  `release_slots` move, copy and drop an element's owner, as functions
  that the checker's `slot` mark (`store`, `load`, `drop`) names, each
  form with a refusal proof. Growth past
  capacity takes the largest of twice the capacity, the length needed and
  4, and moves the slots, and a size check traps
  before the size wraps. Prove on `checkedPaged`: an empty array, a
  repeated reference, a long IR string, an index out of bounds, an
  abandoned builder, growth through `push_all`, and a string that outlives
  its array.
- [x] **The recount with edges** (#4326) (choices 2 and 9): count every element
  that is a reference into the IR heap, in every block that holds
  references, then free each block at 0, dropping its IR elements and
  leaving its NaNVM elements alone. Prove that a caught throw frees an abandoned array and keeps a
  string that a rooted array holds.
- [x] **Lowering and linking behind `containers: true`** (#4328, #4329) (choices 3, 4 and
  8): an array that only feeds `call` or `make_function` keeps a NaNVM
  builder. Any's kind, identity and lifetime hooks learn nibble 11.
  `item`, `length` and `push_all` dispatch between IR and NaNVM arrays.
  `linkCrossing` copies an IR array that crosses into NaNVM, each element
  included, and parks the copy in the root table, its handle in the array's block,
  so that `===` still holds after the crossing; a new Heap `parked(h)`
  answers the box, or 0 once `recover` revoked it.
- [x] **Objects**: the block, `find`, `key` and `push_property`, with
  the kept copy, identity and recount rules that arrays follow (#4338,
  #4339; the key layout is a list in insertion order). Host objects at
  entry stay NaNVM's: see the follow-up.
- [x] **`join`**, then measure paged with IR containers against paged
  with NaNVM containers, then switch the default (#4341, #4342, #4343).
- [x] Run the import-budget proof at each PR and remove rows as their
  calls disappear. `longArray`'s budget is empty.

### Follow-up

- [x] **Host objects at entry**: copy at entry via Any's `ir_object`; the
  loader admits a host plain object before the export, so `find` / `item`
  stay on the IR path and `readFields`' budget is empty
  ([containers.md, open question 1](../../../doc/sasha-gil/ir/containers.md#open-questions)).

#### Design (OQ1) — copy at entry

Decided (2026-12-07): **copy at entry** into an IR object, matching the
no-rust plan default (decision 2). Not "host constructs IR on the host"
as a separate ABI: the host still boxes a JS object as NaNVM, then the
loader admits it with Any's `ir_object`, which builds one IR object from
that NaNVM object (nested objects recursively; other values, including
host arrays, stay as they are). `find` / `item` / `key` / `length` then
stay on the IR path. Linked programs export `any.ir_object` for that
admission (host coordination, same idea as `heap.enter`). The import
budget of `readFields` is empty once admission runs before the export.
Dual-host: the same admit on the counting host and on NaNVM's.

##### Later

- Host arrays at entry (leave NaNVM until a budget needs them).
- Identity of two admissions of one JS object: each `ir_object` is a new
  IR object, so `(a, b) => a === b` is false when the host passes the
  same JS object twice (or the same object nested in two places). Under
  copy-at-entry that is the decided semantics for this slice, not a
  NaNVM-style identity-preserving `own`. A later slice can memoize
  admissions if a budget or a proof needs `===` across host args.
- Deep graphs larger than the host stack (worklist, as release already
  does for drop).

### What the first draft found

A prototype on the arena showed that the checker refuses the plain
moves. Sealing `Heap.alloc`'s result gives an array owner. Reading a slot
gives raw bits from `Memory.load64`, and `Any.dup` refuses them because
the lifetime pass only duplicates an existing owner. A store of raw bits
does not consume the value that `push` owns. Choice 5 of containers.md
answers this with typed slot functions, the same pattern as the root
transfer in [h4.md](../../../doc/sasha-gil/ir/h4.md#ownership-safe-transfer-required).
