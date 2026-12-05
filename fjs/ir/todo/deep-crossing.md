## A deep array's crossing into NaNVM

**Priority:** P3
**Status:** open

### Problem

An array of the IR heap crosses into NaNVM as a copy that it keeps
([containers.md, choices 4 and 9](../../../doc/sasha-gil/ir/containers.md)).
In [`containers`](../runtime/containers/module.f.js), `nanvm_copy` makes
that copy through `nanvm_made`, which crosses each item through
`nanvm_item`, which calls `nanvm_copy` for an item that is an array. So
the crossing takes three calls per level of nesting, and an array nested
about 20,000 deep that crosses into NaNVM (passed to a NaNVM call, a
`make_function`, or the host) overflows the host's stack.

The last drop and the recount no longer recurse: since #4326 they give up
nested arrays through a worklist linked through each block's `+8` word.
The crossing cannot reuse that word the same way, as `+8` holds the
park handle of the array's own copy, and a copy half made must stay
reachable to be dropped if a later item's crossing fails.

### Ideas

- An explicit stack of pending arrays and their builders, kept in a
  block of the IR heap, so the crossing is one loop.
- Cross bottom up: walk to the leaves first, so that each array's items
  already have their copies when its own copy is made.
