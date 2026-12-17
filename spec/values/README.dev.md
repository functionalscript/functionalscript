## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `index` in [`module.f.js`](./module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — one of each kind of value: a number, a
string, a boolean, `null`, an array, and `typeof` a `bigint` — with every
output `fjs compile` makes of it: the expression graph (EDAG), the Rust and
the WebAssembly that Rust builds to. Its Run button calls the default export
with `1` and `2`, as JavaScript and as WebAssembly, and shows what each call
returned or threw.

## Refused by design

Refused by design, each page showing what `fjs compile` prints and what to write instead:

- [An Array Hole Is Refused](../refused/values/arrays/holes/README.md)
- [A `__proto__:` Key Is Refused](../refused/values/objects/proto-key/README.md)
- [`\'` in a Double-Quoted String Is Refused](../refused/values/strings/apostrophe-escape/README.md)
