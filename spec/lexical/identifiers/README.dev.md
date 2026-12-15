## Development notes

**Status:** ASCII names implemented; non-ASCII names and Unicode escapes are not implemented yet and are refused

### Demo

The compiler demo offers the programs `identifiers` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example as a function of one number — ASCII names with `_` and `$`, and
reserved words as keys — with every output
`fjs compile` makes of it: the expression graph (EDAG), the Rust and the
WebAssembly that Rust builds to. Its Run button calls the default export
with `1` and `2`, as JavaScript and as WebAssembly, and shows what each
call returned or threw.

### Links

The rest of JavaScript's identifier grammar is on the [roadmap](../../todo/README.md).
