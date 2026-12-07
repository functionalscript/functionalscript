## Production site tools and libraries page

**Priority:** P3
**Status:** blocked
**Blocked by:** [Production site foundation](production-site-foundation.md)

### Problem

The production site's Tools & Libraries section is a placeholder after the
foundation. A user should find what the repository ships that they can use,
what each does, and an example of using it.

### Proposal

Use each module's README as the primary source, and take its user-facing
description and usage examples, not its implementation notes. Candidates:

- **Compiler:** `fjs compile` as a user runs it, from the [`fjs`
  README](../../README.md). [`fjs/compiler/README.md`](../../compiler/README.md)
  describes the passes and representations, which is development material.
- **DataJS:** the [specification](../../../spec/datajs/README.md) and its
  implementation in [`fjs/media/datajs/`](../../media/datajs/README.md).
- **CAS:** [`fjs/cas/`](../../cas/README.md).
- **MCP and Evo:** [`fjs/mcp/`](../../mcp/README.md) and
  [`fjs/cas/evo/`](../../cas/evo/README.md).
- **RTTI:** [`fjs/rtti/`](../../rtti/README.md) and its
  [guide](../../rtti/guide/README.md).
- **Cryptography:** [`fjs/crypto/`](../../crypto/README.md). Its README is a
  list of modules, so each module's own README or demo carries the
  description.
- **SUL:** [`fjs/sul/`](../../sul/README.md).
- **NaNVM:** the Rust crate, [`nanvm/lib/`](../../../nanvm/lib/README.md),
  and its published Rust API reference. [`fjs/nanvm/`](../../nanvm/README.md)
  holds the operator test data and its printer, which is development
  material.

Where a README mixes the two audiences, consider splitting it so the page
and the README share one text, rather than copying the user-facing part.

This task decides the selection and how each entry is presented.

### Tasks

- [ ] Choose the tools and libraries, and each one's source.
- [ ] Present each with a description, a usage example and a link to its
      details.

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
