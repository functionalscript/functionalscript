## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `index` in [`module.f.js`](./module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a property read with `.`, a computed
index, and a string key — with every output `fjs compile` makes of it: the
expression graph (EDAG), the Rust and the WebAssembly that Rust builds to.
Its Run button calls the default export with `0` and `1`, as JavaScript and
as WebAssembly, and shows what each call returned or threw.

### Links

- The page's text was split into the pages it lists; the links about keys and prototype names moved with it, to [constant keys](./constant-keys/README.dev.md), [computed keys](./computed-keys/README.dev.md) and [built-in names](./built-in-names/README.dev.md).

## Refused by design

Refused by design, each page showing what `fjs compile` prints and what to write instead:

- [A Prototype's Method Is Refused](./dev/prototype-calls/README.md)
- [A Prototype's Name Is Refused](./dev/prototype-names/README.md)
- [A Key Computed at Run Time Is Refused](./dev/runtime-keys/README.md)
