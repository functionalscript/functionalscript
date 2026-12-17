# `\'` in a Double-Quoted String Is Refused

**`"\'"` is not FunctionalScript.** `"\'"` is valid JavaScript, and
`fjs compile` refuses it by design, with `unexpected token` at the string.

A double-quoted string is a JSON string in FunctionalScript, so that a JSON document is a module's value as it stands, and JSON has no `\'` escape. JavaScript reads `"\'"` as `"'"`; FunctionalScript refuses the escape, and the apostrophe is written as itself, or escaped in a single-quoted string ([strings](../../../../values/strings/README.md)).

## Examples

```js
export default "\'";
```

JavaScript answers `'` for the same module.

## What to Write Instead

Write the apostrophe as itself:

```js
export default "'";
```

It answers `'`.

## Reference

- ECMA-262: [String literals](https://tc39.es/ecma262/#sec-literals-string-literals)
- RFC 8259: [Strings](https://www.rfc-editor.org/rfc/rfc8259#section-7)
