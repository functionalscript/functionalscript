# Unary Plus

```js
export default [+"5", +true, +null];
```

Unary `+` is JavaScript's: the conversion of its operand to a number.

- A string is read as a number.
- An object is converted through its `valueOf` and `toString`.
- A `bigint`, also one an object converts to, throws.

It is not `Number(x)`, which accepts a `bigint`, and is never replaced with it.

| Expression | Result |
|------------|--------|
| `+"5"` | `5` |
| `+true` | `1` |
| `+null` | `0` |
| `+1n` | throws |

## An Index

Since `+x` is a number or a throw, it is a numeric index as `Number(x)` is:

```js
a[+x]
a?.[+x]
```

See [property access](../../property-access/README.md).

## Examples

Called with no arguments the example returns `[5, 1, 0]`.

## Reference

- ECMA-262: [Unary + operator](https://tc39.es/ecma262/#sec-unary-plus-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Unary_plus>
