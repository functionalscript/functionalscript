## Production site specification page

**Priority:** P3
**Status:** open

### Problem

The production site's Specification section has the language
specification, the CLI reference and the output formats, one page per
source beside a shared panel ([The production site](../README.md#the-production-site)).
What it still lacks: the specification's interactive examples, and the
second-priority sources below.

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
- **Compiler output formats:** [`spec/command-line/output/README.md`](../../../spec/command-line/output/README.md),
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

- [x] Choose the documents and the section's structure: one page per source
      of `spec/`, beside a panel of the chapters and the references
      ([`../production-site/specification/`](../production-site/specification/module.f.js)).
- [x] Render them with the dev site's README rendering, and leave out
      `todo/`, `design/` and `undecided/`.
- [ ] The specification's demos beside their chapters, served and run as
      the Demos page's online compiler is.
- [ ] Add the EDAG and DataJS specifications.
- [ ] Refuse a repository link on a public page
      ([production-site-refuse-repository-links](production-site-refuse-repository-links.md)).

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
- [The production site](../README.md#the-production-site): the Tools page
  describes the command line these documents are a reference for.
