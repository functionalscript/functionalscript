## Development notes

**Status:** implemented

### Demo

The compiler demo offers `Boolean conversion` in [`module.f.js`](../module.f.js), with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), calling the same
program as JavaScript and WebAssembly with `0` and `1`. It converts the input,
an omitted operand, a nonempty string, an empty array and an empty object.

### Links

- The common runtime body is [`fjs/js/runtime`](../../../fjs/js/runtime/module.f.js).
- The reserved-global rule is in [global names](../../todo/2365-global-names.md).
