## A function as an item of an array, called from a callback

**Priority:** P2
**Status:** open

Found 2026-12-15 while lowering function groups for the compiler run
(#4665), and kept apart from that work at the owner's request.

### Problem

A program that holds a function of its own as an item of an array and
calls it from a callback of `map` runs as JavaScript and fails as WASM:

```js
const inc = x => x + 1
export const f = () => [inc].map(f => f(4))
```

JavaScript answers `[5]`. The program, lowered and run on the JS host,
throws `unexpected type` instead.

### Task

1. Add the program above as a witness of the host proof of
   `fjs/ir/from_fast`, failing first.
2. Find where the item reaches the callback with a type that its call
   does not take, and fix it there, not by a fallback.

### Finding (2026-12-16)

The function item may not be the cause. Inside a group witness of
`localgroups.f.js`, `[1].map(_ => 1)` throws as well, with no function
in the array: L1 has bodies of `every` and `filter` but none of `map`, so
the call reads the array's member `map`, which the IR runtime's arrays do
not have. Check this first, with a witness that holds no function: the
fix may be an L1 body of `map`, as of `every` and `filter`.
