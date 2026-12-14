# `export let` Is Refused

**`export let` is not FunctionalScript.** `export let a = 1;` is valid JavaScript, and
`fjs compile` refuses it by design: the demo below shows what it prints.

FunctionalScript admits local and module-level [variables](../../bindings/variables/README.md),
but exports expose immutable values rather than live mutable bindings. Export
a `const` snapshot of the selected value; `export let` remains refused.
[Exports](../exports/README.md) describes the admitted forms.

## Examples

```js
export let a = 1;
export default a;
```

The demo on this page compiles the module above with this build's `fjs compile`,
and shows the line it prints and the token it refuses. Below that it shows what
JavaScript answers for the same module: `1`.

## What to Write Instead

Export a `const`:

```js
export const a = 1;
export default a;
```

It answers `1`.

## Reference

- ECMA-262: [Exports](https://tc39.es/ecma262/#sec-exports)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/let>
