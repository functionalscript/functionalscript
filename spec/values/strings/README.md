# Strings

Both quote styles accept JSON escapes and braced Unicode escapes (`\u{…}`).
A single-quoted string also accepts an
escaped apostrophe, `\xHH` and `\v`:

```js
export default ["hello!", 'hello!'];
```

The escapes, the quotes and where a string may stand are specified in
[string literals and escape sequences](../../lexical/string-escapes/README.md).

## Examples

```js
export default (...a) => ["hello!", 'hi!'][Number(a[0])].length;
```

Called with `0` it returns `6`, the length of `"hello!"`; called with `1`, `3`, the length of `'hi!'`.

## Reference

- ECMA-262: [String literals](https://tc39.es/ecma262/#sec-literals-string-literals), [The String type](https://tc39.es/ecma262/#sec-ecmascript-language-types-string-type)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String>
