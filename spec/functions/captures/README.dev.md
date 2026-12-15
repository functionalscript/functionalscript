## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `captures` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a closure: the inner function captures
the outer parameter and a module `const` — with every output `fjs compile`
makes of it: the expression graph (EDAG), the Rust and the WebAssembly that
Rust builds to. Its Run button calls the default export with `1` and `10`,
as JavaScript and as WebAssembly, and shows what each call returned or
threw.

### Links

- The frame is the one the [function-frame](../../design/3111-function-frame.md) design and the EDAG's closed-scope model ([`["frame", N]`](../../../todo/edag-stage1-discussion.md)) describe.

### History

A capture was an error only while a function had no frame to capture with, a restriction whose reason is gone ([DESIGN.md §12](../../../doc/DESIGN.md#12-preserve-harmless-javascript-conventions)).
