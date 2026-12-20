## Walk each shared node once in a demand trial

**Priority:** P2
**Status:** wip

### Problem

Linking a module whose value reaches imports of imports takes minutes. With
L1 split into eight submodules that import each other
([#4797](https://github.com/functionalscript/functionalscript/pull/4797)),
`npm start compile` passed CI's 30-minute limit:
`fjs/wasm/runtime/l1/members/module.f.js` links in 27 s and
`members/array/module.f.js` in over 7 minutes, where the same code in one
file links in seconds.

The time is all in [`demand`](../demand/module.f.js): `fromFast`'s final
`anchored` calls `requiredPrefixLength`, whose trials call `demandsFrom`.
That walk expands every node each time it meets it, so it walks the graph's
paths, not its nodes. In `members/module.f.js` the walked graph has 201
distinct nodes, yet each of its 15 failed trials walks about 22 million
steps: each submodule's value is shared by every operand that reads it,
and every level of imports multiplies the paths.

### Proposal

Within one trial, walk a shared node again only if a request matched since
its last walk began. The established values grow only with a match, so a
second walk with no match in between repeats the first step for step: it
meets no request, and it meets no barrier, for the first met none and the
trial goes on. The answer stays exactly what it is now, so the linked
graph and every output stay byte-identical, and a trial takes at most the
graph's nodes times its requests in steps.

A walk that skipped every second visit, whatever matched in between, would
be simpler and closer to evaluation (a shared node runs once), but it
changes answers: a request met inside a shared node before an earlier
request matched is met on the second visit today. That is a semantic
change for its own note, not part of this fix.

### Tasks

- [ ] `demandsFrom` records, per walked node, the request index its last
      walk began at, and skips a node walked at the current index.
- [ ] A proof that a deep chain of shared nodes is linear, and that a node
      walked again after a match still meets a later request.
- [ ] Confirm byte-identical linked output: L1 split and flat, and
      `npm start compile` over the tree.
