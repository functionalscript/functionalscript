## Quote a string through `stringLiteral`

**Priority:** P4
**Status:** open

### Problem

[`ir/print`](../module.f.js)'s `quote` spells a string "how JSON quotes it",
and writes that rule itself: a table of JSON's short escapes
(`shortEscapes`), two surrogate predicates (`isHigh`, `isLow`), the
lone-surrogate test over neighbouring code units, and the `\uXXXX` fallback
for a control character.

Each of those already has an owner:

- [`js/string_escape`](../../../js/string_escape/module.f.js) is, by its own
  header, the one source of truth for the escapes and "the one writer of a
  quoted string built on them". Its `stringLiteral` is ECMAScript's
  `QuoteJSONString`, lone surrogates included, and every other writer of a
  quoted string in the tree — the JSON and DataJS serializers, the JavaScript
  writer, the website — goes through it.
- [`text/code_point`](../../../text/code_point/module.f.js) derives
  `isHighSurrogate` and `isLowSurrogate` from constants its comment says
  appear "exactly once".

At `8ff47f92` the two functions agree on every input tried: each of the
`0x1_0000` code units alone, before a low surrogate, and after a high one —
no difference from each other or from the host's `JSON.stringify`. So `quote`
is a second implementation of a rule the IR's text does not own, kept in
agreement by nothing: a change to JSON's escape set, or a fix to the
lone-surrogate rule, lands in one and not the other.

### Proposal

`quote` becomes `stringLiteral`, imported; `shortEscapes`, `isHigh` and
`isLow` go. Whether the name `quote` stays as a re-binding or its importers
(`ir/check`, `ir/lifetime`) take `stringLiteral` directly is a naming
question: `print`'s own JSDoc links to `#quote`, which argues for keeping the
name and saying in one line whose rule it is.

The dependency is downward — `ir/print` already imports `text/utf16` and
`basen/base16` — and `js/string_escape` imports nothing from the IR.

Worth a sentence in `print`'s header either way: the IR's string literal
*is* a JSON string, by reference to `js/string_escape`, rather than by a
description of the rule that has to be kept true by hand.

### Tasks

- [ ] `quote` is `stringLiteral`; the local table and predicates are removed
- [ ] `print`'s proof holds a short escape, a control character, a lone
      high and a lone low surrogate, and a pair, as the pin that the IR's
      spelling did not move
- [ ] the header says the literal is `js/string_escape`'s

### Related

- [190](../../../text/todo/190-text-code-unit-string-boundary.md) — the
  single-character code ↔ string boundary, the same "one owner in
  `fjs/text`" argument one level down.
- [one text per admitted body](../../../compiler/todo/one-text-per-admitted-body.md)
  — filed with this one: another rule spelled where it is used instead of
  where it is defined.
