# Comments

Comments are treated as [trivia](../whitespace/README.md) and do not directly
affect program evaluation. Line breaks within comments remain significant
wherever JavaScript's syntax depends on line terminators
([where a line break matters](../whitespace/README.md#where-a-line-break-matters)).

```js
// a line comment runs to the end of the line

/** @type {number} */
export default -42.5;
```

|Form|Syntax|
|----|------|
|line comment|`// ...`|
|block comment|`/* ... */`|

Comments belong to the module language. A `.json` input containing one is an
error, because JSON has no comments.

## Line Comments

A line comment, `// ...`, runs to the next newline or to the end of the file.

## Block Comments

A block comment, `/* ... */`, runs to the first `*/` and may span lines. A file
that ends before the `*/` is an error.

The text of either kind may be any characters, non-ASCII included, except U+2028
and U+2029 ([below](#line-terminators)).

## Line Terminators

A comment can separate tokens wherever whitespace can
([trivia](../whitespace/README.md)). At unrestricted boundaries, the `;` that
ends a statement may follow a comment, on the same line or a later one, as any
other token may.

A comment does not stand for a newline. Where a statement omits its `;`, the
next statement begins a new line only if a newline stands between them, inside
a block comment or ending a line comment, as JavaScript counts it
([semicolons and spacing](../../modules/semicolons/README.md)).

U+2028 and U+2029 are refused in a comment, as everywhere outside a string
([line terminators](../whitespace/README.md)). JavaScript ends a line comment at
either, so what follows one is code there, never comment text, and it reads
either inside a block comment as a line break.

## JSDoc

Block comments can contain JSDoc annotations, allowing TypeScript and other
compatible tools to type-check FunctionalScript source files. These annotations
do not affect program evaluation.

## Examples

This page's example is a function of one number — a line comment, a JSDoc comment and a block comment inside an expression:

```js
// a line comment runs to the end of the line

/** @type {(...a: readonly number[]) => number} */
export default (...a) => /* a block comment */ a[0] * 2;
```

Called with `1` it returns `2`; called with `-42.5`, `-85`.

## Reference

- ECMA-262: [Comments](https://tc39.es/ecma262/#sec-comments)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar#comments>
