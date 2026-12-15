## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `templateLiterals` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a template literal with two
substitutions — with every output `fjs compile` makes of it: the expression
graph (EDAG), the Rust and the WebAssembly that Rust builds to. Its Run
button calls the default export with `1` and `2`, as JavaScript and as
WebAssembly, and shows what each call returned or threw.

### Links

The quoted-string counterparts of the template escapes are tracked separately in
[js-string-literals](../../todo/2460-js-string-literals.md), which excludes templates.

The NUL example is [`serializer/names`'s `_name`](../../../fjs/compiler/serializer/names/module.f.mjs), which uses `` `\0${key}\0` ``; its supported equivalent is `` `\u0000${key}\u0000` ``.

### Implementation

This uses the existing shared lexer and cooked-value decoder, without a new AST or FAST node.

### Approval

`sergey-shandar` approved the untagged-template design in [#2822](https://github.com/functionalscript/functionalscript/pull/2822#issuecomment-6106236760), as [DESIGN.md §12](../../../doc/DESIGN.md#new-language-features-start-with-a-todo) requires.

The language designer `sergey-shandar` approved the hexadecimal and vertical-tab increments in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019).
