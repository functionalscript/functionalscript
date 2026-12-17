# A Guarded Namespace Is Refused

**`Object?.is` is not FunctionalScript.** `Object?.is` is valid JavaScript, and
`fjs compile` refuses it by design, with `reserved word` at `Object`.

`Object` is a namespace, not a value: the language reads `Object.is` and `Object.entries` as the static functions they name. A guard asks whether a value is `null` or `undefined`, and a namespace is never either, so `Object?.is` and `Object?.["is"]` are refused at the word. Guarding the function is a call of a value, and stays: `Object.is?.(a, b)` ([static functions](../../../../built-ins/static-functions/README.md)).

## Examples

```js
export default Object?.is(1, 1);
```

JavaScript answers `true` for the same module.

## What to Write Instead

Read the static function without the guard:

```js
export default Object.is(1, 1);
```

It answers `true`.

## Reference

- ECMA-262: [Optional chains](https://tc39.es/ecma262/#sec-optional-chains)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Optional_chaining>
