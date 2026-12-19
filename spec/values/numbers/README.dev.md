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

### What Is Refused

Each of these is valid JavaScript, refused here by design, unless it says
otherwise.

| Spelling | Examples |
|----------|----------|
| a leading decimal point, which JSON leaves out | `.5` |
| a trailing decimal point without a fractional digit, which JSON leaves out | `1.` |
| a legacy leading-zero spelling (an error in strict JavaScript modules too) | `017`, `08` |
| a hexadecimal literal with no digit, or a word or digit directly after it (errors in both languages) | `0x`, `0xg`, `0x1g` |
| a binary literal with missing or other digits, or a word directly after it | `0b`, `0b2` |
| an octal literal with missing digits, the digits `8` or `9`, or an identifier directly after it | `0o`, `0o8` |
| a leading, trailing or repeated separator; one next to a radix prefix, decimal point, exponent marker, sign or bigint suffix; one after a leading decimal zero | `1__0`, `1_`, `0x_1` |
| a prefix before an arrow function, a syntax error in both languages | `-(...a) => 1`, `~(...a) => 1`, `!(...a) => 1`, `typeof (...a) => 1` |
| a prefix immediately before `**`, matching JavaScript, where `(-2) ** 2` and `-(2 ** 2)` are the readings | `-2 ** 2` |
| two adjacent `-`, the decrement operator, which the language has no rule for | `--1` |

A `.json` output refuses an overflowed `Infinity`, and any `NaN` a negation makes,
since JSON has no spelling for them ([output](../../command-line/output/README.md)).

### Corrections

The public page used to list "no octal (`0o7`) prefix" and "no leading `+`" among
the spellings not recognized. Octal literals are accepted, and a leading `+` is
the unary plus operator; both compile.
