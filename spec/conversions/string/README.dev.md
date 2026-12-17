## Development notes

**Status:** implemented

### Demo

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — `String(exp)` of a number, a `bigint`,
an array and a boolean — with every output `fjs compile` makes of it: the
expression graph (EDAG), the Rust and the WebAssembly that Rust builds to.
Its Run button calls the default export with `42` and `-0.5`, as JavaScript
and as WebAssembly, and shows what each call returned or threw.

The compiler demo has no programs for this page yet: its accepted and refused examples are a follow-up.

### Links

The reserved-global rule is in [global names](../../todo/2365-global-names.md).
