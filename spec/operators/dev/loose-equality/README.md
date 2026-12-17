# Loose Equality Is Not Supported Yet

`a == b` and `a != b` are parsed with JavaScript's equality precedence and left associativity, and `fjs compile` refuses a module that holds one, even where it is never reached, with `== AST-to-FAST conversion is not implemented`. Neither operator is rewritten to its strict counterpart.

JavaScript's `==` and `!=` convert their operands before comparing them, by rules that depend on both types: `0 == ""` and `0 == "0"` are `true` while `"" == "0"` is `false`, and `null == undefined` is `true` while `null == 0` is `false`. A reader cannot tell what a comparison does without knowing both types, so accepting them in the syntax alone does not enable their execution. `===` and `!==` compare without converting, and a conversion that is meant is written, `Number(x)` or `String(x)`.

## Examples

```js
/** @type {(a: unknown, b: unknown) => boolean} */
const same = (a, b) => a == b;
export default same(0, "");
```

JavaScript answers `true` for the same module.

## What to Write Instead

Compare with `===`, and write the conversion you mean, `Number(b)` or `String(a)`:

```js
/** @type {(a: number, b: string) => boolean} */
const same = (a, b) => a === Number(b);
export default same(0, "");
```

It answers `true`. `""` converts to `0`, the conversion `==` made, now written where a reader sees it.

## Reference

- ECMA-262: [Equality operators](https://tc39.es/ecma262/#sec-equality-operators)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Equality>
