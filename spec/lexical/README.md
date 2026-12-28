# Lexical Grammar

A FunctionalScript module consists of tokens, such as identifiers, keywords,
literals and punctuators. Whitespace, line terminators and
[comments](./comments/README.md) between tokens are collectively called trivia.

Trivia generally does not affect program semantics, but line terminators can
affect syntax, as in JavaScript
([where a line break matters](./whitespace/README.md#where-a-line-break-matters)).

This section defines the lexical rules of FunctionalScript. The meaning of
literals is described in the corresponding value type sections:
[numbers](../values/numbers/README.md), [bigints](../values/bigints/README.md),
[strings](../values/strings/README.md).

## Pages

- [Whitespace and line terminators](./whitespace/README.md)
- [Comments](./comments/README.md)
- [Identifiers](./identifiers/README.md)
- [String literals and escape sequences](./string-escapes/README.md)
- [Numbers](../values/numbers/README.md) and [bigints](../values/bigints/README.md), by value

## Reference

- ECMA-262: [ECMAScript language: lexical grammar](https://tc39.es/ecma262/#sec-ecmascript-language-lexical-grammar)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar>
