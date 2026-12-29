## Development notes

**Status:** implemented

### Demo

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — an array literal, a spread into
another, and an element read — with every output `fjs compile` makes of it:
the expression graph (EDAG), the Rust and the WebAssembly that Rust builds
to. Its Run button calls the default export with `1` and `2`, as JavaScript
and as WebAssembly, and shows what each call returned or threw.

The compiler demo has no programs for this page yet: its accepted and refused examples are a follow-up.

### What Is Refused

An elision, a comma where an element would stand, is valid JavaScript and refused
by design at that comma, with `array hole`:

```js
[1, , 2]
[, 1]
[,]
```

The same comma in an array pattern skips an element
([destructuring](../../bindings/destructuring/README.md)), which is where the
grammar reads it.

### Spread Errors

A spread of a value that is not iterable fails with `a spread of a value that is
not iterable`, where JavaScript's `GetIterator` throws a `TypeError`. A
FunctionalScript object cannot define `Symbol.iterator`, so no object is
iterable. The `.rs` output spreads through `nanvm-lib`'s `get_iterator`.
