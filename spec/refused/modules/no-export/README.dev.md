## Development notes

**Status:** refused by design

The row `mod.no-export` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [module structure](../../../modules/README.md) gives its reason.

### Demo

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module
above, with this build's `fjs compile`, and shows the line it prints and the
token it refuses. Below that it shows what JavaScript answers for the same
module: `undefined`. Its replacement is [`alternative.f.js`](./alternative.f.js), the module in *What to Write Instead*.

The unused `a` binding in `sample.mjs` is intentional. A code-quality check
correctly reports it as unused: the example must have no exports. Exporting
`a` would remove the refusal, and deleting the binding would leave an empty
module instead of the nonempty module this example demonstrates.

### A Better Message

Today `fjs compile` prints `unexpected end` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
