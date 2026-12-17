## Development notes

**Status:** refused by design

The row `st.expression` of [refused constructs](../../../../todo/refused-constructs.md)
registers the refusal, and [call statements](../../../../functions/call-statements/README.md) gives its reason.

### Demo

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module
above, with this build's `fjs compile`, and shows the line it prints and the
token it refuses. Below that it shows what JavaScript answers for the same
module: `1`. Its replacement is [`alternative.f.js`](./alternative.f.js), the module in *What to Write Instead*.

The discarded `o.x;` expression in `sample.mjs` is intentional. A code-quality
check correctly reports that it has no effect; removing it would remove the
construct this negative example must show the compiler refusing.

### A Better Message

Today `fjs compile` prints `unexpected token` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
