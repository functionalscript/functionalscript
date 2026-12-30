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

- The EDAG of `` `hello ${a}!` ``, with `A` the lowered expression for `a`, is
  `['+', ['+', 'hello ', ['String', A]], '!']`.
- Skipping empty pieces of text preserves every conversion.

This uses the existing shared lexer and cooked-value decoder, without a new AST or FAST node.

### Approval

`sergey-shandar` approved the untagged-template design in [#2822](https://github.com/functionalscript/functionalscript/pull/2822#issuecomment-6106236760), as [DESIGN.md §12](../../../doc/DESIGN.md#new-language-features-start-with-a-todo) requires.

The language designer `sergey-shandar` approved the hexadecimal and vertical-tab increments in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019).

### What Is Refused

Valid JavaScript, not supported yet, and refused:

- JavaScript's other template escapes, such as identity escapes;
- raw C0 controls other than CR and LF;
- line continuations.

Valid JavaScript, refused by design:

- the NUL shorthand `\0`, even when followed by an otherwise valid character:
  write `` `\u0000${"key"}\u0000` `` for `` `\0${"key"}\0` ``;
- a tagged template, such as `` tag`a${b}c` ``.

Errors in both languages:

- a hexadecimal escape with missing or non-hexadecimal digits, such as `\x8?`;
- a malformed or unterminated template.

For a refused line continuation, join the lines without the continuation sequence
to keep the value. Before marking a module compiler-compatible with the `.f.js`
extension, normalize any spellings not supported yet that it uses: template
support alone does not admit every existing template spelling. The codebase's
NUL rule also applies to proofs, helpers and host adapters.
