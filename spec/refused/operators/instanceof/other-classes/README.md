# `instanceof` Other Than `Array` Is Refused

**`instanceof` is not FunctionalScript.** `[] instanceof Map` is valid JavaScript, and
`fjs compile` refuses it by design, with `the right operand of instanceof must be Array` at the `instanceof`.

`x instanceof Array` is in the language ([`instanceof`](../../../../operators/instanceof/README.md)): an array is the one kind of value with a class of its own. Any other right operand is refused, since JavaScript answers it by walking the prototype chain of `x` for that class's `prototype`, and FunctionalScript has neither the chain nor other classes to name.

## Examples

```js
export default [] instanceof Map;
```

JavaScript answers `false` for the same module.

## What to Write Instead

Ask whether a value is an array with `instanceof Array`:

```js
export default [] instanceof Array;
```

It answers `true`.

## Reference

- ECMA-262: [InstanceofOperator](https://tc39.es/ecma262/#sec-instanceofoperator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/instanceof>
