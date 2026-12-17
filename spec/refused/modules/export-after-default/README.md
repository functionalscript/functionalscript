# An Export After `export default` Is Refused

**`export default 1; export const` is not FunctionalScript.** `export default 1; export const a = 2;` is valid JavaScript, and
`fjs compile` refuses it by design, with `unexpected token` at the second `export`.

A module reads in one order: imports first, then constants, then `export default`, last. JavaScript lets the statements stand in any order; FunctionalScript keeps the one, so a reader finds the module's answer at its end ([module structure](../../../modules/README.md)).

## Examples

```js
export default 1;
export const a = 2;
```

JavaScript answers `1` for the same module.

## What to Write Instead

Move `export default` to the end of the module:

```js
export const a = 2;
export default 1;
```

It answers `1`.

## Reference

- ECMA-262: [Exports](https://tc39.es/ecma262/#sec-exports)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/export>
