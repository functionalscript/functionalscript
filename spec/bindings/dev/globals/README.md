# A Global Is Refused

**`globalThis` is not FunctionalScript.** `globalThis` is valid JavaScript, and
`fjs compile` refuses it by design, with `` `globalThis` is not supported: a module cannot read its environment; pass the value in as an argument `` at `globalThis`.

A FunctionalScript module has no free names: everything it reads it binds or imports. Unadmitted JavaScript globals, such as `JSON`, `globalThis` and `Promise`, are no exception, so a name no `const`, parameter or import binds is refused (`const not found`). The built-ins the language admits, such as `Number`, `String`, `Object.is` and `Math.log2`, are recognized by name ([built-ins](../../../built-ins/README.md)).

## Examples

```js
export default globalThis.Math.max(1, 2);
```

JavaScript answers `2` for the same module.

## What to Write Instead

Write the function, or import it from a module:

```js
/** @type {(a: number, b: number) => number} */
const max = (a, b) => a < b ? b : a;
export default max(1, 2);
```

It answers `2`.

## Reference

- ECMA-262: [The Global Object](https://tc39.es/ecma262/#sec-global-object)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/globalThis>


## Development notes

**Status:** refused by design

The row `name.unbound` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [global names](../../../todo/2365-global-names.md) gives its reason.

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module in the
first example, and its replacement is [`alternative.f.js`](./alternative.f.js),
the module in *What to Write Instead*. The demo shows the line `fjs compile`
prints, the token it refuses, and what JavaScript answers for the same module.

### A Better Message

Today `fjs compile` prints `` `globalThis` is not supported: a module cannot read its environment; pass the value in as an argument `` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
