## Development notes

**Status:** syntax AST implemented; FAST lowering deferred

The row `op.loose-equality` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [operators](../../README.md) gives its reason.

### Demo

The demo compiles [`sample.mjs`](./sample.mjs), the module above,
and displays the AST-to-FAST conversion failure. Below that it shows what JavaScript answers for the same
module: `true`. Its replacement is [`alternative.f.js`](./alternative.f.js), the module in *What to Write Instead*.

### Implementation

`a == b` and `a != b` are retained in syntax and resolved source AST as `['==', a, b]` and `['!=', a, b]`, respectively, with JavaScript equality precedence and left associativity. The language designer approved AST admission and deferred FJS support in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019). AST-to-FAST conversion explicitly fails, even for unreachable occurrences. The [TODO](../../../todo/loose-equality.md) tracks semantics and lowering. Neither operator is rewritten to its strict counterpart.

### A Better Message

Today `fjs compile` prints `== AST-to-FAST conversion is not implemented`
for the module. The demo proposes additional guidance: the reason for the module, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
