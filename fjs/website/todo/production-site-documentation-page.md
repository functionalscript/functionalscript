## Production site documentation page

**Priority:** P3
**Status:** blocked
**Blocked by:** [Production site foundation](production-site-foundation.md)

### Problem

The production site's Documentation section is a placeholder after the
foundation. A user needs the language and its tools described for a user,
without the development material around them.

### Proposal

Candidate sources:

- **The language specification:** [`spec/`](../../../spec/README.md), with
  its interactive `demo.f.js` examples. Leave out `spec/todo/`,
  `spec/design/` and `spec/undecided/`, which are proposals, design notes
  and open questions rather than the language as it is.
- **The CLI reference:** the generated one ([`../cli/`](../cli/module.f.js),
  served at `/cli/` on the dev site) and the [`fjs` README](../../README.md)
  it sits beside. Leave out the README's Architecture section.
- **Compiler input and output:** [`spec/command-line/`](../../../spec/command-line/README.md),
  [output formats](../../../spec/command-line/output.md) among them.
- **DataJS:** the specification in [`spec/datajs/`](../../../spec/datajs/README.md).
- **Converting JavaScript:** [`doc/CONVERTING.md`](../../../doc/CONVERTING.md)
  is written for contributors, but its account of what the compiler refuses,
  and how to rewrite it, may serve a user porting their own code.

Reuse the generated CLI reference and the specification's demos rather than
rendering them a second way. This task decides the selection, the structure
of the section, and whether it is one page or several.

### Tasks

- [ ] Choose the documents and the section's structure.
- [ ] Render them with the dev site's README rendering and demos, and leave
      out each document's development parts.

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
