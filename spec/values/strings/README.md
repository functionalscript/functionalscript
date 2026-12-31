# Strings

```js
export default ["hello!", 'hello!'];
```

A string is an immutable sequence of UTF-16 code units, with the same semantics
as JavaScript strings. No operation changes a string: each one, such as `slice`
or `+`, returns a new string.

A character outside the Basic Multilingual Plane is two code units:

```js
export default ["😀".length, "😀"[0] === "\ud83d"];
```

returns `[2, true]`.

How a string is written, its quotes and escape sequences, is specified in
[string literals and escape sequences](../../lexical/string-escapes/README.md).

## Examples

```js
export default (...a) => ["hello!", 'hi!'][Number(a[0])].length;
```

Called with `0` it returns `6`, the length of `"hello!"`; called with `1`, `3`, the length of `'hi!'`.

## Reference

- ECMA-262: [String literals](https://tc39.es/ecma262/#sec-literals-string-literals), [The String type](https://tc39.es/ecma262/#sec-ecmascript-language-types-string-type)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String>
