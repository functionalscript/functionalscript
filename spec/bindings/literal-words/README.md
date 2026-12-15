# Binding a Literal Word Is Refused

**`const undefined` is not FunctionalScript.** `const undefined = 1` is valid JavaScript, and
`fjs compile` refuses it by design, with `reserved word` at `undefined`.

`undefined`, `NaN` and `Infinity` are names in JavaScript, not keywords, so a module may bind them: after `const undefined = 1`, `undefined` is `1`. FunctionalScript reads the three as the values they spell everywhere, so binding one is refused, and a reader can trust what the word means.

## Examples

```js
const undefined = 1;
export default undefined;
```

JavaScript answers `1` for the same module.

## What to Write Instead

Give the constant a name of its own:

```js
const one = 1;
export default one;
```

It answers `1`.

## Reference

- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/undefined>
