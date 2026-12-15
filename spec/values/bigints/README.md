# Bigints

A `bigint` is written as a number's integer part — `0`, or digits not
starting with `0` — followed directly by a lowercase `n`: `0n`, `34n`,
`123456789012345678901234567890n`. Like a number it is unsigned: `-34n` is
the [unary minus](../numbers/README.md) applied to `34n`, which lowering folds into the
leaf `-34n` as it folds a negated number, and `-0n` is `0n`, since a `bigint`
has no negative zero, as in JavaScript.

```js
export default [0n, 34n, -34n];
```

A hexadecimal integer part, as a [number](../numbers/README.md) writes it, takes the
`n` too: `0x10n` is `16n` and `0XFFn` is `255n`, exact at any width, and
`-0x8000000000000000n` folds into the leaf `-9223372036854775808n`. An
output writes `0x10n` exactly as it writes `16n`, and one that refuses a
`bigint` refuses it whatever its spelling: `.json` refuses every one.

```js
export default [0x10n, 0XFFn, -0x8000000000000000n];
```

Binary and octal integer parts also take `n`: `0b101n` and `0B101n` are `5n`; `0o17n` and `0O17n` are `15n`.
Numeric separators may occur between digits in every admitted base,
`1_000n`, `0xFF_FFn`, `0b1010_0011n` and `0o7_7n`, under the same separator rules as
[numbers](../numbers/README.md). Values remain exact at any width and outputs use decimal.

The syntax is those integer parts and the `n`. A fraction or
an exponent (`1.5n`, `1e3n`), a leading zero (`01n`) and an uppercase `N` are
errors in both languages. JSON has no spelling for a `bigint`, so a `.json`
output refuses one ([output](../../command-line/output/README.md)).

## Examples

```js
export default (...a) => [[0n, 34n, -34n][Number(a[0])] * 2n, typeof 34n];
```

Called with `0` it returns `[0n, "bigint"]`; called with `1`, `[68n, "bigint"]`; called with `2`, `[-68n, "bigint"]`.

## Reference

- ECMA-262: [The BigInt type](https://tc39.es/ecma262/#sec-ecmascript-language-types-bigint-type)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt>
