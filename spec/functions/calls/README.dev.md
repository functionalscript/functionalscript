## Development notes

**Status:** implemented

### Demo

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a call of a call, and a method call
with a spread argument — with every output `fjs compile` makes of it: the
expression graph (EDAG), the Rust and the WebAssembly that Rust builds to.
Its Run button calls the default export with `1` and `3`, as JavaScript and
as WebAssembly, and shows what each call returned or threw.

The compiler demo has no programs for this page yet: its accepted and refused examples are a follow-up.

### What Is Refused

- **A prohibited member function call,** valid JavaScript refused by design: a
  compilation error ([prototype calls](../../property-access/dev/prototype-calls/README.md)).
- **The read of a built-in name** stays refused even where the call is admitted
  ([prototype names](../../property-access/dev/prototype-names/README.md)).

### Links

The prohibited and allowed calls are held by [`fjs/js/prototype`](../../../fjs/js/prototype/module.f.js).
