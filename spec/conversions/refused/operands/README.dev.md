## Development notes

**Status:** refused by design

The row `op.conversion-call-shape` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [operators and functions](../../../principles/README.md#operators-and-functions) gives its reason.

### Demo

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module
above, with this build's `fjs compile`, and shows the line it prints and the
token it refuses. Below that it shows what JavaScript answers for the same
module: `1`. Its replacement is [`alternative.f.js`](./alternative.f.js), the module in *What to Write Instead*.

The extra argument in `sample.mjs` is intentional. A code-quality check
correctly reports a superfluous argument to `Number`; removing it would turn
the negative example into an accepted conversion and stop testing this refusal.

### A Better Message

Today `fjs compile` prints `Number takes one argument` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
