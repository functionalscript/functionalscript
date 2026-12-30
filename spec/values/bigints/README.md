# Bigints

```js
export default [0n, 34n, -34n];
```

A `bigint` represents an integer of arbitrary precision, with the same semantics
as JavaScript's `BigInt`. Unlike a number, it holds every integer exactly.

A `bigint` is written as a number's integer part, `0` or digits not starting with
`0`, followed directly by a lowercase `n`:

```js
0n
34n
123456789012345678901234567890n
```

## Negative Bigints

Like a number, a `bigint` literal is unsigned. `-34n` is the
[unary minus](../numbers/README.md#negative-numbers) applied to `34n`, which
lowering folds into the leaf `-34n`, as it folds a negated number.

`-0n` is `0n`: a `bigint` has no negative zero, as in JavaScript.

## Other Bases

Hexadecimal, binary and octal integer parts, as a
[number](../numbers/README.md) writes them, take the `n` too. Values are exact at
any width.

```js
export default [0x10n, 0XFFn, -0x8000000000000000n];
```

| Source | Value |
|--------|-------|
| `0x10n` | `16n` |
| `0XFFn` | `255n` |
| `-0x8000000000000000n` | the leaf `-9223372036854775808n` |
| `0b101n`, `0B101n` | `5n` |
| `0o17n`, `0O17n` | `15n` |

## Numeric Separators

Numeric separators may occur between digits in every admitted base, under the same
rules as [numbers](../numbers/README.md#numeric-separators):

```js
1_000n
0xFF_FFn
0b1010_0011n
0o7_7n
```

## Outputs

A `bigint`'s spelling does not affect its value: `0x10n` and `16n` are the same
`bigint`. The FunctionalScript, DataJS and EDAG outputs write it in decimal, as
`16n`; the Rust output writes its sign and 64-bit words. JSON output does not
support `bigint` values.

## Examples

```js
export default (...a) => [[0n, 34n, -34n][Number(a[0])] * 2n, typeof 34n];
```

Called with `0` it returns `[0n, "bigint"]`; called with `1`, `[68n, "bigint"]`; called with `2`, `[-68n, "bigint"]`.

## Reference

- ECMA-262: [The BigInt type](https://tc39.es/ecma262/#sec-ecmascript-language-types-bigint-type)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt>
