## IR values the host holds survive a recover

**Priority:** P2
**Status:** wip

### Problem

A plain object that the host admits at entry with `any.ir_object` is an
owned IR object that only the host holds
([`admitHostObjects`](../l0/host/count/module.mjs)). It has no root in
the Heap's table, so the recount that a `recover` at depth 0 runs treats
it as garbage
([host-boundary-inventory.md §3.2](../../../doc/sasha-gil/ir/host-boundary-inventory.md#32-admitted-host-object-b2)).

The input that breaks it, at main `16451e0`, on the counting host with
the Heap bracket bound (`withIrHeap`): admit `{ x: 1, y: { z: 3 } }`,
`keep`, call an export that throws, take the thrown value, `recover`.

- Release paged heap (the default): `recover` traps inside
  `heap.walk_pages`.
- Debug paged heap: `recover` frees the object; the host's next use of it,
  or `any.forget`, traps.

Calling `any.forget` before `recover`, or `heap.root` on the object before
the call, avoids both. An abandoned nested structure that the program
built itself is reclaimed without a trap, so the release heap's trap is
specific to this shape; its cause is not established.

### Proposal

As [heap.md, The root table](../../../doc/sasha-gil/ir/heap.md#the-root-table)
planned ("The host"): an IR value the host holds past a call is a
root-table entry, taken before the `enter` of any call it survives, and
the host's release unroots and drops it. Then find why the release heap's
recount traps on this shape rather than freeing it.

### Findings and proposal (H0 to H2)

[host-held-roots.md](../../../doc/sasha-gil/ir/host-held-roots.md)
(#4465) reproduces three separate defects: **A** the admitted object is
not a root (both paged heaps); **B** the release heap's sweep frees a
page ahead of its walk that joins the run before it, and the walk traps
in `walk_pages` (no host needed); **C** the release heap's `root` takes a
box that names no IR block and the recount writes a count outside the
heap. The counting host's missing `heap.leave` masks A after a first
successful call. Proposed contract E1 to E5 and owner decisions D1 to D5
are in that note's §5 and §7; nothing is decided yet.

### Tasks

- [x] H0: the input above, and S1 to S7, on both paged heaps (scratch runs).
- [x] H1: ownership model and the ten questions.
- [x] H2: alternatives and a recommended fix.
- [ ] Owner decisions D1 to D5.
- [ ] B and C fixed in the Heap, with heap proofs on both paged heaps.
- [ ] A: admitted values rooted by the loader and released by handle,
      the host's `leave` after a success (D5), with host proofs.
- [ ] The contract written into heap.md's root table section; this file deleted.

### Related

- [no-rust.md](./no-rust.md), step 7 (L3)
- [h4.md, choice 3](../../../doc/sasha-gil/ir/h4.md#3-root-table)
