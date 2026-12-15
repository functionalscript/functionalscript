# `this` Is Refused

**`this` is not FunctionalScript.** `this` is valid JavaScript, and
`fjs compile` refuses it by design, with `reserved word` at `this`.

JavaScript's `this` is an input a function receives from how it is called rather than from its arguments: `o.f()` passes `o`, `(0, o.f)()` passes `undefined`, and an arrow takes the `this` of the code around it, which at a module's top level is `undefined`. FunctionalScript keeps a function's inputs to its parameters, so the value a function reads is the value it was given, and `this` is refused by design.

## Examples

```js
export default typeof this;
```

JavaScript answers `undefined` in Node.js, Deno and browsers, where a module's `this` is `undefined`, and `object` in Bun, which gives it one: even the engines do not agree on what `this` is.

## What to Write Instead

Pass the value as a parameter:

```js
/** @type {(o: { readonly n: number }) => number} */
const get = o => o.n;
export default get({ n: 1 });
```

It answers `1`. The object is an argument, so what the function reads does not depend on how it is called.

## Reference

- ECMA-262: [The this keyword](https://tc39.es/ecma262/#sec-this-keyword)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/this>
