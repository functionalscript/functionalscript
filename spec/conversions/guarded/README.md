# A Guarded Conversion Is Refused

**`Number?.(x)` is not FunctionalScript.** `Number?.(x)` is valid JavaScript, and
`fjs compile` refuses it by design, with `reserved word` at `Number`.

`?.(` calls a value unless it is `null` or `undefined`. A conversion is an operator, not a value, so it has no nullishness to guard, and `Number?.(x)` is refused at the word. The conversion is written `Number(x)`.

## Examples

```js
export default Number?.("1");
```

JavaScript answers `1` for the same module.

## What to Write Instead

Write the conversion without the guard:

```js
export default Number("1");
```

It answers `1`.

## Reference

- ECMA-262: [Optional chains](https://tc39.es/ecma262/#sec-optional-chains)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Optional_chaining>
