# Logical Not and `typeof`

```js
export default [!0, ![], typeof null, typeof (1 + 2)];
```

## `!`

`!` converts its operand as JavaScript's `ToBoolean` does and negates it. An
array or an object is truthy however empty.

| Expression | Result |
|------------|--------|
| `!0`, `!""`, `!null`, `!undefined`, `!NaN` | `true` |
| `![]`, `!{}` | `false` |

## `typeof`

`typeof` is the type tag of its operand, the string JavaScript gives.

| Operand | Result |
|---------|--------|
| `undefined` | `"undefined"` |
| a boolean | `"boolean"` |
| a number | `"number"` |
| a `bigint` | `"bigint"` |
| a string | `"string"` |
| `null`, an array, an object | `"object"` |
| a function | `"function"` |

`typeof` is a reserved word, so it names no `const` and no parameter, while
`{ typeof: 1 }` and `a.typeof` are a key and a property name as in JavaScript.

The FunctionalScript writer spells it with a space after the word:

```js
typeof 1
typeof (1+2)
```

## Examples

Called with no arguments the example returns `[true, false, "object", "number"]`.

## Reference

- ECMA-262: [Logical NOT operator](https://tc39.es/ecma262/#sec-logical-not-operator) and [`typeof`](https://tc39.es/ecma262/#sec-typeof-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof>
