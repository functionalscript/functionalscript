# More Than 16 Fixed Parameters Are Refused

**`17 parameters` is not FunctionalScript.** `(a, b, …, q) => q` is valid JavaScript, and
`fjs compile` refuses it by design, with `more than 16 fixed parameters` at the 17th parameter, `q`.

A function has at most 16 fixed parameters, a language limit set so that every valid function can be written, with the right `length`, by every backend. A 17th fixed name is refused; a rest parameter takes any number of arguments ([parameters](../README.md)).

## Examples

```js
/** @type {(...p: number[]) => number} */
const f = (a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p, q) => q;
export default f(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17);
```

JavaScript answers `17` for the same module.

## What to Write Instead

Take many arguments with a rest parameter, or pass one object:

```js
/** @type {(...p: readonly number[]) => number | undefined} */
const f = (...p) => p[16];
export default f(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17);
```

It answers `17`.

## Reference

- ECMA-262: [Function definitions](https://tc39.es/ecma262/#sec-function-definitions)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/rest_parameters>
