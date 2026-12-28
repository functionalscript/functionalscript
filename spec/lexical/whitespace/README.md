# Whitespace and Line Terminators

```js
const a = [1, 2];
export default a
    .length;
```

Trivia consists of whitespace, line terminators and
[comments](../comments/README.md). FunctionalScript admits JSON's four
whitespace characters, the same four DataJS admits:

| Character | Code point | Kind |
|-----------|------------|------|
| space | U+0020 | whitespace |
| tab | U+0009 | whitespace |
| line feed (LF) | U+000A | newline |
| carriage return (CR) | U+000D | newline |

CR followed by LF is one line break.

## Where Trivia Stands

Trivia may appear between tokens, before the first token, and after the last
token. It generally does not affect program behavior, except where line
terminators are syntactically significant
([where a line break matters](#where-a-line-break-matters)).

## Line Breaks in Expressions

A line break inside an expression does not end it: the next line continues the
expression, as in JavaScript. The exceptions are listed in
[where a line break matters](#where-a-line-break-matters).

| Source | Reads as |
|--------|----------|
| `a`, then `.length` on the next line | `a.length` |
| `a`, then `[0]` on the next line | `a[0]` |
| `a`, then `+ 2` on the next line | `a + 2` |
| `f`, then `(1)` on the next line | the call `f(1)` |

## Where Trivia Is Needed

Trivia is needed only where two tokens would otherwise read as one:

```js
const a     // not consta (module structure)
1 .x        // not 1.x (property access)
```

See [module structure](../../modules/README.md) and
[property access](../../property-access/README.md).

## Where a Line Break Matters

JavaScript restricts a line break at a few boundaries, and so does
FunctionalScript ([functions](../../functions/README.md)):

- before `=>`;
- after `return`;
- after `throw`.

There the trivia is a line break if a newline of any of the three forms stands
in it, inside a block comment or not ([comments](../comments/README.md)).

A line break also ends a statement written without its `;`, before the next
statement ([semicolons and spacing](../../modules/semicolons/README.md)).

## Line Terminators in Strings

JavaScript's other two line terminators, U+2028 and U+2029, may stand raw inside
a [string](../../values/strings/README.md), as in JSON.

## Examples

This page's example is a function of one number — tabs, spaces and line breaks between the tokens of one expression:

```js
export default (...a) =>
	a[0]
    +
	1;
```

Called with `1` it returns `2`; called with `2`, `3`.

## Reference

- ECMA-262: [White space](https://tc39.es/ecma262/#sec-white-space), [Line terminators](https://tc39.es/ecma262/#sec-line-terminators)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar#white_space>
