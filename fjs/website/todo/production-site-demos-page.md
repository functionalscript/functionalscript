## Production site demos page

**Priority:** P3
**Status:** blocked
**Blocked by:** [Production site foundation](production-site-foundation.md)

### Problem

The production site's Demos section is a placeholder after the foundation.
The dev site's compiler demo is an online compiler, but it sits on its
directory's page among that directory's proofs, files and issues. A user
should be able to open it and use it without the rest.

### Proposal

The section is the online compiler: [`fjs/compiler/demo.f.js`](../../compiler/demo.f.js).
It runs the real `compile` over an in-memory file system and shows every
output `fjs compile` writes for a module side by side: JSON, DataJS,
FunctionalScript, EDAG and Rust, with each refusal in the compiler's own
words. A program can span several files, each in a box of its own.

Reuse the demo infrastructure ([`../demo/`](../demo/README.md),
[`../demo-runtime.mjs`](../demo-runtime.mjs)) and the demo's own
description. Do not write a separate implementation.

The compiler's stage demos (its tokenizer, parser and the rest, under
[`fjs/compiler/`](../../compiler/README.md)) are candidates beside it. The
language's examples are on the
[specification page](production-site-specification-page.md), so they are
not repeated here. This task decides the selection and the layout.

### Tasks

- [ ] Serve the online compiler with the shared runtime, without the
      proofs, files and issues of its dev-site page.
- [ ] Decide whether the stage demos go beside it.

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
- [Production site foundation](production-site-foundation.md): decides how
  the modules a demo imports are served.
