## Development notes

**Status:** implemented

### Demo

No programs yet: this page's accepted and refused examples are a follow-up.

### Links

### Repository extensions

This table is about the *language* — what `fjs compile` reads and writes. The repository's own authored FunctionalScript is spelled `.f.mjs` instead, and its type-level APIs live in authored `types.ts`; `.f.js` there is the stage-2 marker, meaning a module the parser/compiler in the same revision accepts. Neither spelling changes what the language is: a `.f.mjs` is the same graph of values a `.f.js` is. The repository extension contract is [`fjs/compiler/README.md`](../../../fjs/compiler/README.md).
