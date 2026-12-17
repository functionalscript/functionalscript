# A Module With No Export Is Refused

**`const a = 1;` is not FunctionalScript.** `const a = 1;` is valid JavaScript, and
`fjs compile` refuses it by design, with `unexpected end` at the end of the module.

A FunctionalScript module is a function of its imports, and what it answers is its exports. A module that exports nothing answers nothing anyone can read, and having no effects it can do nothing else, so a module needs at least one export ([module structure](../../../modules/README.md)).

## Examples

```js
const a = 1;
```

JavaScript answers `undefined` for the same module.

## What to Write Instead

Export what the module computes:

```js
const a = 1;
export default a;
```

It answers `1`.

## Reference

- ECMA-262: [Modules](https://tc39.es/ecma262/#sec-modules)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/export>
