# Operators on `bigint`

```js
export default [2n ** 64n, 7n / 2n, -7n % 2n, 1n < 2];
```

A `bigint` stays exact. Over two of them the arithmetic and bitwise operators
are integer operations of any size.

| Expression | Result |
|------------|--------|
| `2n ** 64n` | `18446744073709551616n` |
| `1n << 70n` | `1180591620717411303424n` |
| `7n / 2n` | `3n` |
| `-7n / 2n` | `-3n`, truncated toward zero |
| `-7n % 2n` | `-1n` |
| `~5n` | `-6n` |

## Comparison

`< <= > >=` weigh a `bigint` against a number by value, while `===` never
equates the two:

| Expression | Result |
|------------|--------|
| `1n < 2` | `true` |
| `3 > 2n` | `true` |
| `1n <= 1.5` | `true` |
| `1n === 1` | `false` |

## Where It Throws

Where JavaScript throws, so does the operation here
([failure is one outcome](../../principles/README.md#failure-is-one-outcome)):

| Expression | Why |
|------------|-----|
| `1 + 1n` | a `bigint` mixed with a number in an arithmetic or bitwise operator |
| `1n >>> 1n` | `>>>` on a `bigint` |
| `1n / 0n`, `1n % 0n` | `/` or `%` by `0n` |
| `2n ** -1n` | a negative `bigint` exponent |

A string still concatenates: `"a" + 1n` is `"a1"`.

## Examples

Called with no arguments the example returns `[18446744073709551616n, 3n, -1n, true]`.

## Reference

- ECMA-262: [The BigInt type](https://tc39.es/ecma262/#sec-ecmascript-language-types-bigint-type)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt>
