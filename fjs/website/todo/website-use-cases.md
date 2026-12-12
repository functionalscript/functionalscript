## Website use cases

**Priority:** P3
**Status:** open

### Problem

The homepage of `functionalscript.com` says what FunctionalScript is but not
what it is used for. The root [`README.md`](../../../README.md#applications)
lists four intended directions:

- pure functional modules in JavaScript and TypeScript applications;
- JSON with computations;
- a query language;
- smart contracts in DeFi.

These are directions, not verified examples. Two of them are on the home
page, each with a runnable example checked against the compiler and Node:
pure logic imported by a JavaScript application, and JSON with computations.
The query language and smart contracts have neither. The repository also has
examples of its own tooling — CI workflow generation, RTTI schema
validation, CAS and Evo over MCP — which show the project's tools rather
than applications of the language.

### Proposal

Research before publishing:

- Find the application areas, demos, examples and actual uses of
  FunctionalScript, in the repository and elsewhere.
- For each, state the concrete problem and why FunctionalScript helps
  compared with plain JavaScript or static JSON.
- Verify each against implemented functionality, with a runnable example or
  a source link.
- Separate demonstrated uses from planned or hypothetical ones. Claim no
  production adoption, smart-contract deployment or distributed execution
  without evidence.

Then add each verified use to the home page's "What it's for" section: one
or two sentences, with its example. No speculative entry is published.

### Tasks

- [ ] Research and verify the candidates.
- [x] Pure logic in JavaScript applications, and JSON with computations, on
      the home page.
- [ ] Add the rest as they are verified.

### Related

- [`../production-site/home.md`](../production-site/home.md): the home
  page the section goes on.
