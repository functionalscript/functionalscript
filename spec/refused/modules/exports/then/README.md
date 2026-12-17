# Exporting `then` Is Refused

**`export const then` is not FunctionalScript.** `export const then = …;` is valid JavaScript, and
`fjs compile` refuses it by design, with `reserved export name then` at `then`.

JavaScript treats any object whose `then` member is a function as a promise, a module namespace included: `await import("./m.mjs")` of a module that exports a function `then` calls it, and answers what it passes on rather than the module. A `then` that is no function is ignored, so whether importing a module answers the module would depend on the type of one export. FunctionalScript reserves `then` as an export name, whatever its value, and nowhere else: a local `const`, a parameter or an import may be called `then` ([exporting a value](../../../../modules/exports/README.md)).

## Examples

```js
/** @type {(resolve: (value: number) => void) => void} */
export const then = resolve => resolve(1);
export default 0;
```

JavaScript answers `0` for the same module, its default export as a static import reads it. The same module loaded with `await import()` answers `1`, what `then` passed on.

## What to Write Instead

Export the value under another name:

```js
/** @type {(resolve: (value: number) => void) => void} */
export const next = resolve => resolve(1);
export default 0;
```

It answers `0`. `await import()` of this module answers the module.

## Reference

- ECMA-262: [Promise Resolve Functions](https://tc39.es/ecma262/#sec-promise-resolve-functions)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise#thenables>
