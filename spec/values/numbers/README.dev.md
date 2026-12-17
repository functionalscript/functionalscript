## Development notes

**Status:** implemented

### Demo

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — number literals: an integer, a
fraction, and exponent forms — with every output `fjs compile` makes of it:
the expression graph (EDAG), the Rust and the WebAssembly that Rust builds
to. Its Run button calls the default export with `0`, `1`, `2` and `3`, as
JavaScript and as WebAssembly, and shows what each call returned or threw.

The compiler demo has no programs for this page yet: its accepted and refused examples are a follow-up.

### Links

The public text says `NaN`, `Infinity` and `-Infinity` are written as DataJS writes them: see the [DataJS specification](../../datajs/README.md).

### Approval

The language designer `sergey-shandar` approved explicit octal literals in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019), under DESIGN.md §12.

### History

The public text says only that `-`, `~`, `!` and `typeof` are the prefix operators. As first written:

> The `-` is the **unary minus operator** ([operators](../../operators/README.md)), the first operator the language had; `~`, the **bitwise not operator**, `!`, the **logical not operator**, and `typeof` are the other prefixes — `~` Stage A of the same operators document, `!` and `typeof` the rows admitted after both stages. 
