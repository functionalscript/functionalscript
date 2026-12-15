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
