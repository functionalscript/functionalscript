# Binding a Built-in's Name Is Refused

**`const String` is not FunctionalScript.** `const String = 1` is valid JavaScript, and
`fjs compile` refuses it by design, with `` `String` is a reserved name; choose another one `` at `String`.

`Array`, `Number`, `Object` and `String` name built-ins the language recognizes: `Number(x)` is a conversion and `Object.is` a static function. A module that binds one of these names would make the same text mean something else, so the names are reserved: binding one, or reading one as a value (`export default String`), is refused.

## Examples

```js
/** @type {(x: number) => string} */
const String = x => "s" + x;
export default String(1);
```

JavaScript answers `s1` for the same module.

## What to Write Instead

Give the function a name of its own:

```js
/** @type {(x: number) => string} */
const s = x => "s" + x;
export default s(1);
```

It answers `s1`.

## Reference

- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String>


## Development notes

**Status:** refused by design

The row `name.intrinsic` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [built-ins](../../../todo/2360-built-in.md) gives its reason.

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module in the
first example, and its replacement is [`alternative.f.js`](./alternative.f.js),
the module in *What to Write Instead*. The demo shows the line `fjs compile`
prints, the token it refuses, and what JavaScript answers for the same module.

### A Better Message

Today `fjs compile` prints `` `String` is a reserved name; choose another one `` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
