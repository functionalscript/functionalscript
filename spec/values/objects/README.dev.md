## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `objects` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — an object literal with an identifier
key, a string key and a computed key — with every output `fjs compile` makes
of it: the expression graph (EDAG), the Rust and the WebAssembly that Rust
builds to. Its Run button calls the default export with `1` and `2`, as
JavaScript and as WebAssembly, and shows what each call returned or threw.

### Links

The rule that a module cannot read `o.__proto__`, and that there are no prototype chains at run time, is in the [property-accessor](../../todo/2330-property-accessor.md) todo.

### Approval

`sergey-shandar` approved the design in [#2828](https://github.com/functionalscript/functionalscript/pull/2828#issuecomment-6111260970), as [DESIGN.md §12](../../../doc/DESIGN.md#new-language-features-start-with-a-todo) requires.
