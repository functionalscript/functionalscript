# `var` Is Refused

**`var` is not FunctionalScript.** `var a = 1` is valid JavaScript, and
`fjs compile` refuses it by design, with `unexpected token` at `var`.

A `var` is a variable: it can be assigned again, it is visible before its declaration as `undefined`, and its scope is the whole function rather than its block. FunctionalScript binds a name with `const`, or with `let` as a variable of its block, declared before it is read ([variables](../../../bindings/variables/README.md)), so `var` is refused.

[Constants](../../../bindings/constants/README.md) gives the reason names are bound with `const`.

## Examples

```js
var a = 1;
export default a;
```

JavaScript answers `1` for the same module.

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
