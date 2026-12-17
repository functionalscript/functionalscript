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


## Development notes

**Status:** refused by design

The row `op.conversion-call-shape` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [operators and functions](../../../principles/README.md#operators-and-functions) gives its reason.

### Demo

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module
above, with this build's `fjs compile`, and shows the line it prints and the
token it refuses. Below that it shows what JavaScript answers for the same
module: `1`. Its replacement is [`alternative.f.js`](./alternative.f.js), the module in *What to Write Instead*.

The extra argument in `sample.mjs` is intentional. A code-quality check
correctly reports a superfluous argument to `Number`; removing it would turn
the negative example into an accepted conversion and stop testing this refusal.

### A Better Message

Today `fjs compile` prints `Number takes one argument` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
