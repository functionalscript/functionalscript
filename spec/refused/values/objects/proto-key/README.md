# A `__proto__:` Key Is Refused

**`__proto__:` is not FunctionalScript.** `{ __proto__: v }` is valid JavaScript, and
`fjs compile` refuses it by design, with `__proto__ requires the computed key form` at the key.

In an object literal, JavaScript reads `__proto__: v` and `"__proto__": v` not as a property but as the object's prototype, so `{ __proto__: [] }` is an object that inherits from an array. FunctionalScript has no prototypes, and giving the key its own-property meaning would make accepted text mean something else than in JavaScript, so the two spellings are refused. The computed key, `["__proto__"]: v`, is an own property in both languages, and is the spelling ([objects](../../../../values/objects/README.md#the-__proto__-key)).

## Examples

```js
export default { __proto__: [] } instanceof Array;
```

JavaScript answers `true` for the same module.

## What to Write Instead

For a property named `__proto__`, write the computed key:

```js
export default { ["__proto__"]: [] } instanceof Array;
```

It answers `false`. The object owns a property named `__proto__` and stays a plain object.

## Reference

- ECMA-262: [Object initializer](https://tc39.es/ecma262/#sec-object-initializer)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Object_initializer#prototype_setter>
