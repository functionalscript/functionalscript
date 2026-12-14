# Binding a Literal Word Is Refused

**`const undefined` is not FunctionalScript.** `const undefined = 1` is valid JavaScript, and
`fjs compile` refuses it by design: the demo below shows what it prints.

`undefined`, `NaN` and `Infinity` are names in JavaScript, not keywords, so a module may bind them: after `const undefined = 1`, `undefined` is `1`. FunctionalScript reads the three as the values they spell everywhere, so binding one is refused, and a reader can trust what the word means.

## Examples

```js
const undefined = 1;
export default undefined;
```

The demo on this page compiles the module above with this build's `fjs compile`,
and shows the line it prints and the token it refuses. Below that it shows what
JavaScript answers for the same module: `1`.

## What to Write Instead

Give the constant a name of its own:

```js
const one = 1;
export default one;
```

It answers `1`.

## Reference

- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/undefined>
