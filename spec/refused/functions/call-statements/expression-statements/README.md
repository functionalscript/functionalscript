# An Expression Statement That Is No Call Is Refused

**`o.x;` is not FunctionalScript.** `o.x;` is valid JavaScript, and
`fjs compile` refuses it by design, with `unexpected token` at the `o`.

A statement whose value is discarded and that is no call, such as `o.x;`, `a + 1;` or `Number(x);`, does nothing a later statement can see: an operator's result thrown away is almost always a mistake. FunctionalScript admits a call statement, which can assert, and refuses the rest. A statement opening with `(`, `[` or a backtick is refused too, since it would continue the line before it ([call statements](../../../../functions/call-statements/README.md)).

## Examples

```js
/** @type {(o: { readonly x: number }) => number} */
const f = o => {
    o.x;
    return o.x + 1;
};
export default f({ x: 0 });
```

JavaScript answers `1` for the same module.

## What to Write Instead

Remove the statement, or bind the value with `const` and use it:

```js
/** @type {(o: { readonly x: number }) => number} */
const f = o => {
    return o.x + 1;
};
export default f({ x: 0 });
```

It answers `1`.

## Reference

- ECMA-262: [Expression statement](https://tc39.es/ecma262/#sec-expression-statement)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/Expression_statement>
