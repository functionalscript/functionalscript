# An Export That Binds Nothing Is Refused

**`export const {}` is not FunctionalScript.** `export const {} = {};` is valid JavaScript, and
`fjs compile` refuses it by design, with `module exports nothing` at the `export`.

An exported pattern exports each name it binds, so `export const {} = {};` exports nothing, and a module made of it is a module with no export ([no export](../no-export/README.md)). JavaScript admits the text; FunctionalScript refuses it as `module exports nothing`.

## Examples

```js
export const {} = {};
```

JavaScript answers `undefined` for the same module.

## What to Write Instead

Export a name:

```js
export const a = 1;
export default a;
```

It answers `1`.

## Reference

- ECMA-262: [Exports](https://tc39.es/ecma262/#sec-exports)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Destructuring>
