# `var` Is Refused

**`var` is not FunctionalScript.** `var a = 1` is valid JavaScript, and
`fjs compile` refuses it by design, with `` `var` is not supported; use `const`, or `let` for a variable that changes `` at `var`.

A `var` is a variable: it can be assigned again, it is visible before its declaration as `undefined`, and its scope is the whole function rather than its block. FunctionalScript binds a name with `const`, or with `let` as a variable of its block, declared before it is read ([variables](../../variables/README.md)), so `var` is refused.

[Constants](../../constants/README.md) gives the reason names are bound with `const`.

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


## Development notes

**Status:** refused by design

The row `st.var` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [constants](../../constants/README.md) gives its reason.

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module in the
first example, and its replacement is [`alternative.f.js`](./alternative.f.js),
the module in *What to Write Instead*. The demo shows the line `fjs compile`
prints, the token it refuses, and what JavaScript answers for the same module.

### A Better Message

Today `fjs compile` prints `` `var` is not supported; use `const`, or `let` for a variable that changes `` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
