## Production site demos page

**Priority:** P3
**Status:** blocked
**Blocked by:** [Production site foundation](production-site-foundation.md)

### Problem

The production site's Demos section is a placeholder after the foundation.
The dev site has many interactive demos, each on its directory's page among
that directory's proofs, files and issues. A user should be able to find
and run a selection of them without the rest.

### Proposal

Reuse the demo infrastructure ([`../demo/`](../demo/README.md),
[`../demo-runtime.mjs`](../demo-runtime.mjs)) and each demo's own
`demo.f.js` and description. Do not write separate implementations.
Candidates:

- **Compiler:** the demos under [`fjs/compiler/`](../../compiler/README.md),
  from the tokenizer and parser to the Rust output.
- **Language specification:** the demos beside each chapter of
  [`spec/`](../../../spec/README.md).
- **WebAssembly:** [`fjs/nanvm/demos/`](../../nanvm/demos/README.md), the same
  source run as JavaScript and compiled to WebAssembly.
- **Cryptography:** the demos under [`fjs/crypto/`](../../crypto/README.md).
- **RTTI:** the [RTTI guide](../../rtti/guide/README.md)'s demos.
- **Data formats:** DataJS, JSON and Markdown in
  [`fjs/media/`](../../media/README.md), and their grammars in `fjs/ebnf/lib/`.
- **SUL:** [`fjs/sul/`](../../sul/README.md)'s demo.
- **Playground:** the games in [`../playground/`](../playground/README.md).

This task decides the selection, how they are grouped, and whether each
demo gets a page of its own or the section links to one per group.

### Tasks

- [ ] Choose the demos and how they are grouped.
- [ ] Serve each demo with the shared runtime, without the proofs, files
      and issues of its dev-site page.

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
- [Production site foundation](production-site-foundation.md): decides how
  the modules a demo imports are served.
