## IR values the host holds survive a recover

**Priority:** P2
**Status:** open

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

### Tasks

- [ ] A host proof of the input above on both paged heaps.
- [ ] Admitted values rooted by the loader and released by `any.forget`.
- [ ] The release heap's recount trap explained, and fixed or refused loudly.

### Related

- [no-rust.md](./no-rust.md), step 7 (L3)
- [h4.md, choice 3](../../../doc/sasha-gil/ir/h4.md#3-root-table)
