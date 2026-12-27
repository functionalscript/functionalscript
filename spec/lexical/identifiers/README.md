# Identifiers

```js
const _x = 1;
const $0 = 2;
export default [_x, $0, { if: 3 }.if];
```

An identifier is ASCII:

1. a letter `A`–`Z` or `a`–`z`, `_` or `$`;
2. then any number of those, or the digits `0`–`9`.

| Source | An identifier? |
|--------|:--------------:|
| `a`, `_x`, `$0`, `a_$1` | yes |
| `1a` | no |

## Identifiers and Keywords

Every word in a module is spelled this way:

- a [binding name](../../bindings/README.md);
- an identifier key;
- the name after `.`;
- a keyword.

Which words may name a binding is the reserved-word rule of
[shared values](../../bindings/constants/README.md). A reserved word may still be
a key or a property name, `{ if: 1 }` and `a.default` included.

## Non-ASCII Keys

Identifiers use ASCII characters. Property keys containing non-ASCII characters
can be written as [string literals](../string-escapes/README.md):

```js
{ "é": 1 }
o["é"]
```

## Examples

This page's example is a function of one number — ASCII names with `_` and `$`, and reserved words as keys:

```js
const _x = 1;
const $0 = 2;
const a_$1 = { if: 3, default: 4 };
export default (...a) => [_x + a[0], $0, a_$1.if, a_$1.default];
```

Called with `1` it returns `[2, 2, 3, 4]`; called with `2`, `[3, 2, 3, 4]`.

## Reference

- ECMA-262: [Names and keywords](https://tc39.es/ecma262/#sec-names-and-keywords)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar#identifiers>
