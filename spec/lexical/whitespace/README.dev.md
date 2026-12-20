## Development notes

**Status:** implemented; JavaScript's other whitespace is refused, see below

### Demo

The compiler demo offers the programs `whitespace` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example as a function of one number — tabs, spaces and line breaks between
the tokens of one expression — with every output `fjs compile` makes of it:
the expression graph (EDAG), the Rust and the WebAssembly that Rust builds
to. Its Run button calls the default export with `1` and `2`, as JavaScript
and as WebAssembly, and shows what each call returned or threw.

### Links

The four whitespace characters are specified for DataJS under [whitespace](../../datajs/README.md#whitespace). The refused hashbang comment is tracked in [hash comments](../../../fjs/compiler/todo/083-compiler-hash-comments.md).

### What Is Refused

Each of these is valid JavaScript, refused here by design.

- JavaScript's other whitespace: VT (U+000B), FF (U+000C), U+FEFF, and the
  Unicode space separators such as NBSP (U+00A0) and U+3000, a byte order mark
  at the start of the file included
  ([source text](../../command-line/source-text/README.md)). A no-break space
  where `export default 1;` has its space is refused with `unexpected token`.
- U+2028 and U+2029 outside a string, a comment included, since an invisible
  line break is no line break here.
- A hashbang comment, `#!` at the start of the file.
- A line break after `return`. JavaScript ends the statement there and returns
  `undefined`; FunctionalScript inserts no `;` at a newline as such
  ([module structure](../../modules/README.md)), so it refuses the line break
  rather than read `return 1`. A line break before `=>` or after `throw` is not
  listed here: it is an error in JavaScript too.

Any other character outside a string or a comment is part of a token or an
error, as it is in JavaScript.
