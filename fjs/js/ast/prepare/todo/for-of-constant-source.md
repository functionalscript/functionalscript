## A written `for…of` over a constant array

**Priority:** P3
**Status:** open

### Problem

In a module's value, a loop over a constant array keeps the helper spelling:
precomputation folds the source's length out of the test (`index < 3`), and
[`forOfLoopOf`](../../loop/for_of/module.f.js) recognizes the test only as
`index < items.length`.

```js
export default k => { let t = 0; for (const x of [1, 2, 3]) { t = t + x * k } return t }
```

The helper text written for it is not a fixed point at once: the text it
reads back to is written differently, and that second text is the fixed
point. The same holds before `for…of` statements were written, so it is not
a regression, but the loop is one the writer should recover.

### Direction

Recognize the folded test where the bound is the length of the constant
array the round reads, and write `for(const x of items)`.

### Related

- [`continue`, `break` and `return`](./for-of-exits.md)
- [source loops](../../../../edag/to_fast/source/loops/README.md)
