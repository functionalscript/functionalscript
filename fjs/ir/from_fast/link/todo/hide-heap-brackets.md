## Hide the Heap brackets from a linked program

**Priority:** P1
**Status:** wip

S3.2 of [host-contract.md](../../../../../doc/sasha-gil/ir/host-contract.md) (C4): a linked program exports the Heap names the host contract lists, and not `heap.enter`, `heap.leave`, `heap.note_throw`, `heap.recover`, or `heap.park`. Those functions stay in the program, because entries bracket themselves and recovery still uses them. A standalone heap proof that calls them builds the heap module on its own.

An IR throw records the throw-time admit count inside the program, so recovery does not need the host to call `heap.note_throw`.

Stacked on #4570. This file is deleted when the change lands.
