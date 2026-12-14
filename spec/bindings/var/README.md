# `var` Is Refused

**`var` is not FunctionalScript.** `var a = 1` is valid JavaScript, and
`fjs compile` refuses it by design: the demo below shows what it prints.

A `var` is a variable: it can be assigned again, it is visible before its declaration as `undefined`, and its scope is the whole function rather than its block. FunctionalScript binds a name with `const`, or with `let` as a variable of its block, declared before it is read ([variables](../variables/README.md)), so `var` is refused.

[Constants](../constants/README.md) gives the reason names are bound with `const`.

## Examples

```js
var a = 1;
export default a;
```

The demo on this page compiles the module above with this build's `fjs compile`,
and shows the line it prints and the token it refuses. Below that it shows what
JavaScript answers for the same module: `1`.

## What to Write Instead

Bind the name with `const`:

```js
const a = 1;
export default a;
```

It answers `1`.

## Reference

- ECMA-262: [Variable statement](https://tc39.es/ecma262/#sec-variable-statement)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/var>
