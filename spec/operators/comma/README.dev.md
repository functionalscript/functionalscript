## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `comma` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs the assertion form above with every output `fjs
compile` makes of it: the expression graph (EDAG), the Rust and the
WebAssembly that Rust builds to. Its Run button calls the default export with
`1` and with `-1`, as JavaScript and as WebAssembly, and shows what each call
returned or threw.

### Links

- The EDAG linking and the refused commas without parentheses moved with their text, to the [discarded operands](./discarded-operands/README.dev.md) and [placement](./placement/README.dev.md) pages.

### Approval

`sergey-shandar` directed its implementation in [the LLM working session](https://claude.ai/code/session_01Hqrk4Np3kC1KXH2GHwRbwC) before it began, and approved the design in [#3075](https://github.com/functionalscript/functionalscript/pull/3075#issuecomment-6292543966), as [DESIGN.md §12](../../../doc/DESIGN.md#new-language-features-start-with-a-todo) requires.
