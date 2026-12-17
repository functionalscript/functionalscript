# An Empty Statement Is Refused

**`;;` is not FunctionalScript.** `const a = 1;;` is valid JavaScript, and
`fjs compile` refuses it by design, with `unexpected token` at the second `;`.

JavaScript reads a stray `;` as an empty statement that does nothing. FunctionalScript has one terminator per statement, so `;;` is an error rather than a statement, and a stray `;` cannot hide a statement that was meant to be there ([module structure](../../../modules/README.md)).

## Examples

```js
const a = 1;;
export default a;
```

JavaScript answers `1` for the same module.

## What to Write Instead

Remove the extra `;`:

```js
const a = 1;
export default a;
```

It answers `1`.

## Reference

- ECMA-262: [Empty statement](https://tc39.es/ecma262/#sec-empty-statement)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/Empty>
