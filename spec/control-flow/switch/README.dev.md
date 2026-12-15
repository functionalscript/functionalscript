## Development notes

**Status:** implemented

### Demo

The compiler demo offers `Switch` and `Loop with switch` in
[`module.f.js`](../module.f.js), with their real outputs.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a terminating `switch` with a shared
`case`, and a `default` that throws — with every output `fjs compile` makes
of it: the expression graph (EDAG), the Rust and the WebAssembly that Rust
builds to. Its Run button calls the default export with `0`, `1`, `2` and
`3`, as JavaScript and as WebAssembly, and shows what each call returned or
threw.

### Links

- The plan for further `switch` forms is [`spec/todo/3230-switch.md`](../../todo/3230-switch.md).
- The refusals follow [DESIGN.md §10](../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle).
