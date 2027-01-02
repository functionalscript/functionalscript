# Arrays

```js
export default [
    "hello",
    42,
    [true, null],
];
```

An array is an ordered, immutable collection of values, indexed from zero.

An array:

- may be empty;
- may hold any value, another array or an object included;
- may end with a **trailing comma**
  ([MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Trailing_commas));
- has no **holes**: every array holds a value at each of its indexes.

## Spread

An item may be a **spread**, `...` and any value, at any position and any number
of times:

```js
const a = [1, 2];
export default [[0, ...a, 3], [...a, ...a], [...'a😀']];
// [[0, 1, 2, 3], [1, 2, 1, 2], ['a', '😀']]
```

The operand is evaluated in its place among the items, left to right, and then
iterated, each value it yields becoming one item, as JavaScript's
`SpreadElement` does.

| Operand | Yields |
|---------|--------|
| an array | its elements, in index order |
| a string | its code points, each a string of its own: `[...'😀']` is one item of two code units |
| anything else: `null`, `undefined`, a boolean, a number, a `bigint`, an object, a function | evaluation fails |

Arrays and strings are the only iterable values in FunctionalScript, so they are
the only spread operands. Spreading any other value fails, as it does in
JavaScript.

A call's arguments take a spread the same way
([functions](../../functions/README.md)). An object literal takes a spread too,
with a different reading ([objects](../objects/README.md#object-spread)).

### Sharing

A spread puts its operand's elements in the array, not the operand, so it shares
what an element shares:

```js
const a = [{}];
export default [[...a], a];
```

This holds the object once: a `const` in DataJS, and written where each
reference reaches it in JSON ([output](../../command-line/output/README.md)).
With `const a = [1]` in its place, it shares nothing.

### Outputs

The value outputs, and the code outputs for what is computed ahead of time, write
the array the spread made: `[0, ...[1, 2]]` is `[0, 1, 2]`. A spread in an array
that reads a function's argument is kept:

| Output | `export default a => [0, ...a];` |
|--------|----------------------------------|
| `.js`, `.f.js` | the spread, `export default ($0)=>[0,...$0];` |
| `.rs` | the spread |
| EDAG | its `['...', exp]` item |

EDAG is the program as written, so it keeps a constant spread too:
`[...[1, 2]]` is a different graph from `[1, 2]`, as `1 + 1` is from `2`.

## Examples

```js
export default (...a) => {
    const x = ["hello", a[0], [true, null]];
    return [x.length, [...x, a[0] + 1], x[2][0]];
};
```

Called with `1` it returns `[3, ["hello", 1, [true, null], 2], true]`; called with `2`, `[3, ["hello", 2, [true, null], 3], true]`.

## Reference

- ECMA-262: [Array initializer](https://tc39.es/ecma262/#sec-array-initializer)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array>
