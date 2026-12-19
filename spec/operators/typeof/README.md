# `typeof`

```js
export default [typeof null, typeof (1 + 2)];
```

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

## A Reserved Word

`typeof` is a reserved word, so it names no `const` and no parameter, while
`{ typeof: 1 }` and `a.typeof` are a key and a property name as in JavaScript.

## The Writer

The FunctionalScript writer spells it with a space after the word:

```js
typeof 1
typeof (1+2)
```

## Examples

The example is `["object", "number"]`.

## Reference

- ECMA-262: [The `typeof` operator](https://tc39.es/ecma262/#sec-typeof-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof>
