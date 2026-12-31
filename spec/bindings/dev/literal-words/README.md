# Binding a Literal Word Is Refused

**`const undefined` is not FunctionalScript.** `const undefined = 1` is valid JavaScript, and
`fjs compile` refuses it by design, with `` `undefined` is a reserved name; choose another one `` at `undefined`.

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


## Development notes

**Status:** refused by design

The row `name.literal-word` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [literal words](../../../todo/2445-literal-words-as-references.md) gives its reason.

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module in the
first example, and its replacement is [`alternative.f.js`](./alternative.f.js),
the module in *What to Write Instead*. The demo shows the line `fjs compile`
prints, the token it refuses, and what JavaScript answers for the same module.

### A Better Message

Today `fjs compile` prints `` `undefined` is a reserved name; choose another one `` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
