# An Array Hole Is Refused

**`[1, , 2]` is not FunctionalScript.** `[1, , 2]` is valid JavaScript, and
`fjs compile` refuses it by design, with `array hole` at the comma.

In JavaScript `[1, , 2]` has a hole: an index with no element, which is not the same as an element holding `undefined`, since `1 in [1, , 2]` is `false` and `forEach` skips it. FunctionalScript arrays have no holes, so the empty slot is refused at its comma (`array hole`). The same comma in a pattern is an elision, and stays ([destructuring](../../../../bindings/destructuring/README.md)).

## Examples

```js
export default [1, , 2].length;
```

JavaScript answers `3` for the same module.

## What to Write Instead

Write the element, `undefined` if that is what it holds:

```js
export default [1, undefined, 2].length;
```

It answers `3`. Every index holds an element, so nothing skips it.

## Reference

- ECMA-262: [Array initializer](https://tc39.es/ecma262/#sec-array-initializer)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array#array_methods_and_empty_slots>
