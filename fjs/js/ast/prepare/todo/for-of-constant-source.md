## A written `for…of` over a constant array

**Priority:** P3
**Status:** open

### Problem

The current `tryFold` graph for a constant array yields a native loop even
after module precomputation. The [compiler proof](../../../../compiler/for-of-output.proof.f.js)
covers that case. Earlier graphs still contain a cursor helper. In those
graphs a loop over a constant array keeps its helper spelling because
precomputation folds the source's length out of the test (`index < 3`), and
[`forOfLoopOf`](../../loop/for_of/module.f.js) recognizes the test only as
`index < items.length`.

```js
export default k => { let t = 0; for (const x of [1, 2, 3]) { t = t + x * k } return t }
```

For a value compiled in that earlier representation, the helper text
reaches a fixed point on its second writing.

### Direction

Recognize the folded test where the bound is the length of the constant
array the round reads, and write `for(const x of items)`.

### Related

- [`continue`, `break` and `return`](./for-of-exits.md)
- [source loops](../../../../edag/to_fast/source/loops/README.md)
