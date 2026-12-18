# Logical Not

```js
export default [!0, ![]];
```

`!` converts its operand as JavaScript's `ToBoolean` does and negates it. An
array or an object is truthy however empty.

| Expression | Result |
|------------|--------|
| `!0`, `!""`, `!null`, `!undefined`, `!NaN` | `true` |
| `![]`, `!{}` | `false` |

## Examples

The example is `[true, false]`.

## Reference

- ECMA-262: [Logical NOT operator](https://tc39.es/ecma262/#sec-logical-not-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Logical_NOT>
