# Binding a Built-in's Name Is Refused

**`const String` is not FunctionalScript.** `const String = 1` is valid JavaScript, and
`fjs compile` refuses it by design, with `reserved word` at `String`.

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
