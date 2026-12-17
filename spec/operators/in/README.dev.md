## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `in` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — `"x" in` an object that owns the
entry, and one that does not — with every output `fjs compile` makes of it:
the expression graph (EDAG), the Rust and the WebAssembly that Rust builds
to. Its Run button calls the default export with `0` and `1`, as JavaScript
and as WebAssembly, and shows what each call returned or threw.

### Links

- The decision, the alternatives rejected and the approval are [the `in` record](../../todo/2346-in-operator.md).
- The prototype inventory is listed in [`fjs/js/prototype`](../../../fjs/js/prototype/module.f.js).

### Implementation

The EDAG node is described in [`fjs/edag`](../../../fjs/edag/README.md). Its answer is one body, `runtime.in` in [`fjs/js/runtime`](../../../fjs/js/runtime/module.f.js), the receiver check and then `hasEntry`, which every executor calls or substitutes natively ([DESIGN.md §13](../../../doc/DESIGN.md#13-one-source-of-truth-optimize-by-substitution)).

## Refused by design

Refused by design, showing what `fjs compile` prints and what to write instead:

- [`in` With a Computed Key Is Refused](../../refused/operators/in/computed-key/README.md)
