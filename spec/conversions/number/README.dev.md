## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `number` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — `Number(exp)` of a string, a
hexadecimal string, a `bigint` and the empty string — with every output `fjs
compile` makes of it: the expression graph (EDAG), the Rust and the
WebAssembly that Rust builds to. Its Run button calls the default export
with `7` and `0.5`, as JavaScript and as WebAssembly, and shows what each
call returned or threw.

### Links

- The reserved names are listed in [global names](../../todo/2365-global-names.md) and, in code, as `reservedGlobals` in [`fjs/js/keywords`](../../../fjs/js/keywords/module.f.js), a list beside the keywords rather than among them, since JavaScript has no such keyword.
- Further members of the `Number` namespace are tracked in [built-ins](../../todo/2360-built-in.md).
