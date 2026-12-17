## Development notes

**Status:** refused by design

The row `mod.import-after-export` of
[refused constructs](../../../todo/refused-constructs.md) registers the refusal,
and [module structure](../../../modules/README.md) gives its reason.

### Demo

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module
above, with [`a.f.js`](./a.f.js) beside it, using this build's
`fjs compile`, and shows the line it prints and the token it refuses. Below
that it shows what JavaScript answers for the same module: `1,1`, the import
read before the export it follows. Its replacement is [`alternative.f.js`](./alternative.f.js), the module in *What to Write Instead*.

### A Better Message

Today `fjs compile` prints `unexpected token` at the `import`. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line `alternative.f.js`
writes, as `help`. The page compiles the alternative too, so the suggestion
is one the compiler accepts.
