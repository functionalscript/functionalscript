## Development notes

**Status:** refused by design

The row `name.literal-word` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [literal words](../../../todo/2445-literal-words-as-references.md) gives its reason.

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module in the
first example, and its replacement is [`alternative.f.js`](./alternative.f.js),
the module in *What to Write Instead*. The demo shows the line `fjs compile`
prints, the token it refuses, and what JavaScript answers for the same module.

### A Better Message

Today `fjs compile` prints `reserved word` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
