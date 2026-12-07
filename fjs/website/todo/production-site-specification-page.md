## Production site specification page

**Priority:** P3
**Status:** blocked
**Blocked by:** [Production site foundation](production-site-foundation.md)

### Problem

The production site's Specification section is a placeholder after the
foundation. A user needs the language, and what its tools read and write,
described for a user, with the specification's interactive examples and
without the development material around them.

### Proposal

Candidate sources, in priority order.

First:

- **The language specification:** [`spec/`](../../../spec/README.md), with
  the interactive `demo.f.js` examples beside its chapters. Leave out
  `spec/todo/`, `spec/design/` and `spec/undecided/`, which are proposals,
  design notes and open questions rather than the language as it is.
- **The CLI reference:** the generated one ([`../cli/`](../cli/module.f.js),
  served at `/cli/` on the dev site) and the [`fjs` README](../../README.md)
  it sits beside. Leave out the README's Architecture section.
- **Compiler output formats:** [`spec/command-line/output.md`](../../../spec/command-line/output.md),
  for the FunctionalScript (`.js`, `.f.js`) and Rust (`.rs`) outputs.

Second:

- **The EDAG specification:** [`fjs/edag/`](../../edag/README.md) and its
  [values](../../edag/values.md). The README mixes the format with the
  compiler's design and links to `todo/` issues, so the user-facing part has
  to be chosen, or split out so the page and the README share one text.
- **DataJS:** the specification in [`spec/datajs/`](../../../spec/datajs/README.md).

Reuse the generated CLI reference and the specification's demos rather than
rendering them a second way. This task decides the selection, the structure
of the section, and whether it is one page or several. The second-priority
sources may land in a later pull request.

### Tasks

- [ ] Choose the documents and the section's structure.
- [ ] Render them with the dev site's README rendering and demos, and leave
      out each document's development parts.
- [ ] Add the EDAG and DataJS specifications.

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
- [Production site tools page](production-site-tools-page.md): describes
  the command line these documents are a reference for.
