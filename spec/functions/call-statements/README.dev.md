## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `callStatements` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a call statement in a body: an
assertion that holds for `2` and fails for `5` — with every output `fjs
compile` makes of it: the expression graph (EDAG), the Rust and the
WebAssembly that Rust builds to. Its Run button calls the default export
with `2` and `5`, as JavaScript and as WebAssembly, and shows what each call
returned or threw.

### What Is Refused

An error in both languages:

- **Two calls on one line with no `;`:** `f(1) f(2)` is refused at the second `f`,
  as JavaScript refuses it.

Valid JavaScript, refused by design:

- **A value that is no call,** refused at the statement's name (`unexpected token`):
  an operator's result discarded, `x;`, `x.y;`, `f(x).y;` or `f(x) + 1;`, is almost
  always a mistake. A read made only for its failure is spelled as a `const` or a
  comma operand. A bare array, `[f];`, is refused the same way.
- **The conversions,** `Number(x);` and `String(x);`: each is an operator, not a
  call ([operators and functions](../../principles/operators-and-functions/README.md)).
- **A statement opening with `(` or a backtick:** `(0, o.f)(x);`, `(f(x));`,
  `` `a`.trim(); ``. Each would continue the statement before it where no `;` ends
  it (JavaScript reads `f` on one line and `(g)(x)` on the next as `f(g)(x)`, and a
  backtick there as the tagged template `` f`x` ``, which the grammar refuses at
  its head), so the grammar could not tell them from a new statement with one
  symbol. They are refused, never split into a statement JavaScript would not see.
- **A statement opening with a prefix** opens an operator's result, refused as any
  is.
- **A call on a literal,** `"a".trim();`. A literal continues nothing before it, so
  this has no such hazard; it is left out because no module calls a member of a
  constant for its failure, and whether to admit it is open.
- **A reserved word,** `var`, `for` or `else`, begins no statement, and is refused
  at the word.
- **`"use strict";`,** JavaScript's directive. A module is strict already, so it
  does nothing; whether to admit it as the nothing it is, is open.

### Links

- The register rows [`st.literal-call` and `st.directive`](../../todo/refused-constructs.md) record the two forms the page leaves open.

### Approval

**sergey-shandar** approved the design in [#3095](https://github.com/functionalscript/functionalscript/pull/3095#issuecomment-6296293233), as [DESIGN.md §12](../../../doc/DESIGN.md#new-language-features-start-with-a-todo) requires.

### History

The design first proposed admitting the two `(` spellings, and was amended because a statement opening with `(` would continue the line before it.

### Array-led statements

Array-led expressions are admitted into syntax AST at the same statement
positions, for example `[1, 2].forEach(f);` or `[f][0](x);`. The syntax reader
uses the same discard record, preserving the opening bracket, trailing steps,
precedence and semicolon. The language designer `sergey-shandar` approved this
increment in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019).
Source admission still requires a call for a discarded value, and accepted
calls use the existing required-evaluation lowering. Bare arrays and operator
results are retained in syntax AST but remain refused by source admission.

JavaScript's indexing continuation wins over a new statement:
`f()\n[0](x)` is one expression; `f();\n[0](x)` is two statements. The parser
explicitly declares only `[` as a greedy continuation symbol. The predictive
backend keeps its default strict conflict checks everywhere else. A bare
`return` followed by a newline and an array-led statement retains its omitted
operand and the following, potentially unreachable statement.
