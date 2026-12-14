## Development notes

**Status:** implemented; JavaScript's other whitespace is refused, see the page

### Demo

The compiler demo offers the programs `whitespace` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example as a function of one number — tabs, spaces and line breaks between
the tokens of one expression — with every output `fjs compile` makes of it:
the expression graph (EDAG), the Rust and the WebAssembly that Rust builds
to. Its Run button calls the default export with `1` and `2`, as JavaScript
and as WebAssembly, and shows what each call returned or threw.

### Links

The four whitespace characters are specified for DataJS under [whitespace](../../datajs/README.md#whitespace). The refused hashbang comment is tracked in [hash comments](../../../fjs/compiler/todo/083-compiler-hash-comments.md).
