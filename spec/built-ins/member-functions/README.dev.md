## Development notes

**Status:** implemented

### Demo

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — array member functions chained:
`filter`, `map` and `join` — with every output `fjs compile` makes of it:
the expression graph (EDAG), the Rust and the WebAssembly that Rust builds
to. Its Run button calls the default export with `0` and `2`, as JavaScript
and as WebAssembly, and shows what each call returned or threw.

The compiler demo has no programs for this page yet: its accepted and refused examples are a follow-up.

### Links

- The native completeness table checks every allowed receiver-type/name pair against the compiler's list: [member-functions](../../../nanvm/lib/todo/member-functions.md).
- Each member function is defined once, in [`fjs/js/runtime`](../../../fjs/js/runtime/README.md): as a FunctionalScript body every executor answers it from — `startsWith` the first — or, until its body is written, as a name each executor implements natively.
- The complete name-by-name admission rationale is in [prototype names](../../../fjs/js/prototype/README.md).
- The runtime's own bodies reach a native through an intrinsic, so the runtime names nothing it defines: [`fjs/js/intrinsic`](../../../fjs/js/intrinsic/module.f.js); [the runtime's README](../../../fjs/js/runtime/README.md).
- The Unicode version of the case conversions is recorded in [prototype names](../../../fjs/js/prototype/README.md#unicode-version).
- The native [array](../../../nanvm/lib/src/vm/array/README.md) and [string/number](../../../nanvm/lib/src/vm/string/README.md) documentation gives the method-specific details and implementation-defined cases.
