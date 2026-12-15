## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `comments` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example as a function of one number — a line comment, a JSDoc comment and a
block comment inside an expression — with every output `fjs compile` makes
of it: the expression graph (EDAG), the Rust and the WebAssembly that Rust
builds to. Its Run button calls the default export with `1` and `-42.5`, as
JavaScript and as WebAssembly, and shows what each call returned or threw.
