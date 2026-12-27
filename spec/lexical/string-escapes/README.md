# String Literals and Escape Sequences

```js
export default ["hello!", 'hello!'];
```

String literals can use either single or double quotes. The choice of delimiter
does not affect the string value. When writing strings to FunctionalScript,
DataJS or JSON output, the compiler uses double quotes.

## Escape Sequences

| Escape | Denotes | Double quotes | Single quotes |
|--------|---------|:-------------:|:-------------:|
| `\"` | `"` | ✓ | ✓ |
| `\'` | `'` | — | ✓ |
| `\\` | `\` | ✓ | ✓ |
| `\/` | `/` | ✓ | ✓ |
| `\b`, `\f`, `\n`, `\r`, `\t` | backspace, form feed, line feed, carriage return, tab | ✓ | ✓ |
| `\v` | U+000B, vertical tab | — | ✓ |
| `\xHH` | exactly two hexadecimal digits: a UTF-16 code unit from U+0000 through U+00FF | — | ✓ |
| `\uXXXX` | the UTF-16 code unit `XXXX` | ✓ | ✓ |
| `\u{…}` | a code point ([below](#braced-unicode-escapes)) | ✓ | ✓ |

Hexadecimal digits may use either case. A single-quoted string comes out
between double quotes:

| Source | Output |
|--------|--------|
| `'it\'s'` | `"it's"` |
| `'\x41'` | `"A"` |
| `'\v'` | `"\u000b"` |

## Quotes

Between double quotes, an unescaped `"`, `\` or C0 control character (U+0000
through U+001F) does not stand. Between single quotes the delimiters are
swapped: a `"` stands for itself, and the apostrophe is written `\'`.

## Braced Unicode Escapes

A braced Unicode escape has one or more hexadecimal digits between braces, with a
value from `0` through `0x10ffff`. It is admitted in either quote, and in
templates. Leading zeros and either hex case are allowed. These denote the same
string:

```js
'\u{1f600}'
"\ud83d\ude00"
"😀"
```

A surrogate value such as `\u{d800}` remains a lone UTF-16 code unit, as in
JavaScript.

## Raw Characters

Every other code point may stand raw in either quote, as in JSON:

- DEL (U+007F);
- the C1 controls (U+0080 through U+009F);
- U+FEFF, U+2028 and U+2029;
- a code point above U+FFFF.

## NUL

Write NUL as `\u0000` in any delimiter, or `\x00` in single quotes and templates.
Both are fixed-width and remain unambiguous when a digit follows.

## Every String Position

These rules hold at every string position of a module:

- a value;
- an object key, plain or in brackets;
- the key of a property access in brackets, `o['k']`;
- the path of an `import` statement, and the value of its attribute:
  `with { type: 'json' }` is the attribute `with { type: "json" }` is.

Backtick-delimited [template literals](../../values/template-literals/README.md)
have their own expression syntax and escape policy; `\xHH` and `\v` are admitted
there. JSON and DataJS keep their own string grammars.

## Examples

This page's example is a function of one number — a JSON escape, `\\'` in single quotes, and a `\\u` escape, each string's length:

```js
export default (...a) => ["tab\there", 'it\'s', "\u0041"][Number(a[0])].length;
```

Called with `0` it returns `8`, the length of the first string; called with `1`, `4`; called with `2`, `1`.

## Reference

- ECMA-262: [String literals](https://tc39.es/ecma262/#sec-literals-string-literals)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar#string_literals>
