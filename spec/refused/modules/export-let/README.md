# `export let` Is Refused

**`export let` is not FunctionalScript.** `export let a = 1;` is valid JavaScript, and
`fjs compile` refuses it by design, with `unexpected token` at `let`.

FunctionalScript admits local and module-level [variables](../../../bindings/variables/README.md),
but exports expose immutable values rather than live mutable bindings. Export
a `const` snapshot of the selected value; `export let` remains refused.
[Exports](../../../modules/exports/README.md) describes the admitted forms.

## Examples

```js
export let a = 1;
export default a;
```

JavaScript answers `1` for the same module.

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
