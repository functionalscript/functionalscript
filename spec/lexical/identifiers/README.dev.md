## Development notes

**Status:** ASCII names implemented; non-ASCII names and Unicode escapes are not implemented yet and are refused

### Demo

The compiler demo offers the programs `identifiers` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example as a function of one number — ASCII names with `_` and `$`, and
reserved words as keys — with every output
`fjs compile` makes of it: the expression graph (EDAG), the Rust and the
WebAssembly that Rust builds to. Its Run button calls the default export
with `1` and `2`, as JavaScript and as WebAssembly, and shows what each
call returned or threw.

### Links

The rest of JavaScript's identifier grammar is on the [roadmap](../../todo/README.md).

### What Is Refused

Each of these is valid JavaScript, refused with `unexpected token` until the rest
of the identifier grammar is supported. Write a non-ASCII key as a string,
`{ "é": 1 }`, `o["é"]`.

| Spelling | Examples |
|----------|----------|
| a non-ASCII character in a name, U+200C and U+200D (ZWNJ, ZWJ) included | `const é = 1;`, `{ π: 1 }`, `o.é` |
| a Unicode escape in a name | `const \u0061 = 1;`, `\u{61}`, `{ \u0069f: 1 }` |
