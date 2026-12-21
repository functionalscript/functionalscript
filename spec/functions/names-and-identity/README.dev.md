## Development notes

**Status:** implemented

### Demo

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number. It compares one function with itself
and with a separately written function of the same content, using every output
`fjs compile` makes of it: the expression graph (EDAG), the Rust and the
WebAssembly that Rust builds to. Its Run button calls the default export
with `0` and `1`, as JavaScript and as WebAssembly, and shows what each call
returned or threw.

The compiler demo has no programs for this page yet: its accepted and refused examples are a follow-up.

### What Is Refused

- **`f.name`** is refused at the key of `.`, valid JavaScript refused by design
  ([built-in names](../../property-access/built-in-names/README.md)).

### Links

- The identity of a function group is designed in [function groups](../../design/function-groups.md).

### History

Not exposing a function's name is the decision that retired the proposals that would have exposed one.
