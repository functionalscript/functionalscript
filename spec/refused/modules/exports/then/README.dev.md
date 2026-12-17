## Development notes

**Status:** refused by design

The row `name.reserved-export` of [refused constructs](../../../../todo/refused-constructs.md)
registers the refusal, and [exporting a value](../../../../modules/exports/README.md) gives its reason.

### Demo

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module
above, with this build's `fjs compile`, and shows the line it prints and the
token it refuses. Below that it shows what JavaScript answers for the same
module: `0`, its default export as a static import reads it. The same
module loaded with `await import()` answers `1`, what `then` passed on. Its replacement is [`alternative.f.js`](./alternative.f.js), the module in *What to Write Instead*.

### A Better Message

Today `fjs compile` prints `reserved export name then` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
