## Development notes

**Status:** implemented, including braced Unicode escapes

### Demo

The compiler demo offers the programs `stringEscapes` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example as a function of one number — a JSON escape, `\\'` in single quotes,
and a `\\u` escape, each string's length — with every output `fjs compile`
makes of it: the expression graph (EDAG), the Rust and the WebAssembly that
Rust builds to. Its Run button calls the default export with `0`, `1` and
`2`, as JavaScript and as WebAssembly, and shows what each call returned or
threw.

### Links

JavaScript's other string spellings are described in [js-string-literals](../../todo/2460-js-string-literals.md).

### Approval

The language designer `sergey-shandar` approved the braced Unicode escapes in the
[working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019),
under DESIGN.md §12.

### What Is Refused

Each of these is valid JavaScript, refused here by design.

| Spelling | Where |
|----------|-------|
| `\'`, `\xHH`, `\v` | between double quotes |
| the NUL shorthand `\0` | either quote: write `\u0000`, or `\x00` in single quotes and templates |
| a raw TAB or other C0 control character | either quote |
| a line continuation | either quote |

A braced Unicode escape with empty braces, malformed digits, missing braces or a
value above `0x10ffff` is rejected.

Literal backslash-zero text is ordinary string data, for example `\\0` inside a
quoted source string.
