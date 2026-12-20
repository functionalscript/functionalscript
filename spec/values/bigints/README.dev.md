## Development notes

**Status:** implemented

### Demo

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — `bigint` literals, arithmetic on one,
and its `typeof` — with every output `fjs compile` makes of it: the
expression graph (EDAG), the Rust and the WebAssembly that Rust builds to.
Its Run button calls the default export with `0`, `1` and `2`, as JavaScript
and as WebAssembly, and shows what each call returned or threw.

The compiler demo has no programs for this page yet: its accepted and refused examples are a follow-up.

### What Is Refused

Each of these is an error in both languages:

| Spelling | Example |
|----------|---------|
| a fraction | `1.5n` |
| an exponent | `1e3n` |
| a leading zero | `01n` |
| an uppercase `N` | `1N` |

JSON has no spelling for a `bigint`, so a `.json` output refuses one, whatever its
spelling ([output](../../command-line/output/README.md)).
