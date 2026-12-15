# A Conversion With Other Than One Operand Is Refused

**`Number(1, 2)` is not FunctionalScript.** `Number(x, y)` is valid JavaScript, and
`fjs compile` refuses it by design, with `Number takes one argument` at `Number`.

`Boolean(x)`, `Number(x)`, `String(x)` and `BigInt(x)` are conversion
operators, not calls of a function value. Multiple arguments and spreads are
refused: JavaScript ignores an extra argument, while a spread hides the number
of operands. Each conversion therefore names one plain operand.

The zero-argument forms follow their individual contracts: `Number()` is `0`,
`String()` is the empty string, and `Boolean()` supplies `undefined` to its
common runtime body and returns `false`. `BigInt()` is refused.

## Examples

```js
// @ts-expect-error: TypeScript refuses the second operand too
export default Number("1", 2);
```

JavaScript answers `1` for the same module.

## What to Write Instead

Convert one value:

```js
export default Number("1");
```

It answers `1`.

## Reference

- ECMA-262: [The Number constructor](https://tc39.es/ecma262/#sec-number-constructor-number-value)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/Number>
