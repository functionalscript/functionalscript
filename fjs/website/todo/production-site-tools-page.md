## Production site tools page

**Priority:** P3
**Status:** blocked
**Blocked by:** [Production site foundation](production-site-foundation.md)

### Problem

The production site's Tools section is a placeholder after the foundation.
A user should find FunctionalScript's own tools, what they do, and how to
run them.

### Proposal

The section covers FunctionalScript's own tools only: the compiler's
command line, `fjs`, and `fjs compile` above all. The repository's other
modules (CAS, MCP, RTTI, cryptography and the rest) stay on the dev site.

Use the existing READMEs as the primary source, and take their user-facing
descriptions and usage examples rather than implementation details:

- **The `fjs` CLI:** the [`fjs` README](../../README.md): installing and
  running it, its commands, and `fjs compile`. Leave out its Architecture
  section.
- **Compiling a module:** the Getting Started examples in the
  [root README](../../../README.md).
- **The compiler:** [`fjs/compiler/README.md`](../../compiler/README.md)
  describes its passes and representations, which is development material;
  take at most what a user needs to know about what it accepts and writes.

Link to the [specification page](production-site-specification-page.md)
for the CLI reference and output formats rather than repeating them. This
task decides the selection and presentation.

### Tasks

- [ ] Choose the tool descriptions and usage examples.
- [ ] Link each command to its reference on the specification page.

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
