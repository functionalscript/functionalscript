# `export let` Is Refused

**`export let` is not FunctionalScript.** `export let a = 1;` is valid JavaScript, and
`fjs compile` refuses it by design, with `` `export let` is not supported; use `export const` `` at `let`.

FunctionalScript admits local and module-level [variables](../../../bindings/variables/README.md),
but exports expose immutable values rather than live mutable bindings. Export
a `const` snapshot of the selected value; `export let` remains refused.
[Exports](../../exports/README.md) describes the admitted forms.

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


## Development notes

**Status:** refused by design

The row `mod.export-let` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal.

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module in the
first example, with this build's `fjs compile`, and shows the line it prints and
the token it refuses. Below that it shows what JavaScript answers for the same
module: `1`. Its replacement is [`alternative.f.js`](./alternative.f.js), the
module in *What to Write Instead*.

### A Better Message

Today `fjs compile` prints `` `export let` is not supported; use `export const` `` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
