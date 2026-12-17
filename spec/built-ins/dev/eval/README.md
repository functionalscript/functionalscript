# `eval` Is Refused

**`eval` is not FunctionalScript.** `eval("1")` is valid JavaScript, and
`fjs compile` refuses it by design, with `reserved word` at `eval`.

`eval` runs source text it receives at run time. That text is no part of the module the compiler reads, so nothing about it can be checked before it runs: not that it is FunctionalScript, not what it reads, not that it is pure. The built-ins register never admits it.

## Examples

```js
export default eval("1 + 1");
```

JavaScript answers `2` for the same module.

## What to Write Instead

Write the code itself, where the compiler can check it:

```js
export default 1 + 1;
```

It answers `2`. The code is part of the module, so the compiler checks it as it checks the rest.

## Reference

- ECMA-262: [eval (x)](https://tc39.es/ecma262/#sec-eval-x)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/eval>
