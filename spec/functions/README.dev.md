## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `index` in [`module.f.js`](./module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a function with a rest parameter: the
argument count, and the first argument times ten — with every output `fjs
compile` makes of it: the expression graph (EDAG), the Rust and the
WebAssembly that Rust builds to. Its Run button calls the default export
with `1` and `2`, as JavaScript and as WebAssembly, and shows what each call
returned or threw.

## Refused by design

Refused by design, each page showing what `fjs compile` prints and what to write instead:

- [An Expression Statement That Is No Call Is Refused](./dev/expression-statements/README.md)
- [More Than 16 Fixed Parameters Are Refused](./dev/limit/README.md)
