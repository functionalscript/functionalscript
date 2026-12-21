## Development notes

**Status:** implemented

### Demo

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a function as a value: its `length`,
and a call of it — with every output `fjs compile` makes of it: the
expression graph (EDAG), the Rust and the WebAssembly that Rust builds to.
Its Run button calls the default export with `0` and `2`, as JavaScript and
as WebAssembly, and shows what each call returned or threw.

The compiler demo has no programs for this page yet: its accepted and refused examples are a follow-up.

### What Is Refused

- **A function in a JSON or DataJS result,** even inside an array or an object:
  these outputs refuse it, having no function value.
