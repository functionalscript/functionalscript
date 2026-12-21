## Development notes

**Status:** implemented — nested `while`, `do…while`, classic `for` and declaration `for…of` bodies with conditionals and explicit exits

### Demo

The compiler demo offers the programs `loops` in
[`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example:
the least power of two not below the input, together with the number of steps.
It shows the expression graph (EDAG), Rust and WebAssembly output. Run calls the
default export with `5` and `100`, as JavaScript and WebAssembly, and returns
`[8, 3]` and `[128, 7]`.

### What Is Refused

Valid JavaScript, refused by design:

- **A case whose path reaches its closing brace without an exit:** no case falls
  through to another.
- **A held function capturing a binding reassigned anywhere in its scope,** even
  after the capture or in an unreachable loop
  ([variables](../../bindings/variables/README.md)).

Errors in both languages:

- **An assignment to a constant.** JavaScript throws a `TypeError` at run time;
  this compiler refuses it where it is written (`assignment to const`).
- **`break` or `continue` across an ordinary nested function boundary:** a nested
  function's body cannot break or continue a loop in the enclosing function.
- **`return` in a module body,** a module loop included.

### Links

- The [structured loop construction contract](../../../fjs/edag/from_fast/loops.md) owns helper construction, completion propagation and graph identities.
- The [output contract](../../../fjs/edag/to_fast/source/loops/README.md) records the eligible helper shape and recursive fallback for other graphs.

### Do…while implementation

Syntax AST retains the `do` statement,
its condition, written semicolon and unreachable body statements. Resolved
source uses the shared loop record with `postTest: true`; it does not move the
condition or analyze the body's control flow. The language designer approved
this lowering in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019).

AST-to-FAST conversion uses the existing unconditional loop, body, conditional
break and targeted transfers. The existing resolved-step mechanism places the
condition check both at normal body completion and before an owning continue.
A continue nested in a switch still tests and, when false, breaks the loop.
No new FAST operation, generated function boundary or runtime primitive is needed.

### Classic `for` implementation

No new graph or VM operation is needed.

### `for…of` implementation

Normalization uses the existing structured loop inputs, results and scoped
completion transport, then emits an internal EDAG `tryFold` operation. The
iteration callback receives the item and the current aggregate state. The
exhaustion callback supplies the final state. EDAG interpretation and the
Rust backend call the common runtime implementation. JavaScript emits a native
`for…of`. See the [fold proposal](../../../doc/sergey-shandar/for-of.md).

### Terminal unconditional loop

FAST ignores breaks after an unconditional return or throw. A break in a conditional arm is conservatively retained, including `if (false) { break; }`; syntax AST retains all of these statements.

Source resolution retains the loop's target identity. FAST normalization
determines whether a reachable owning break permits normal completion. Normalization uses the existing loop
operations with no normal result or false-condition exit. The loop itself ends
its FAST block; there is no synthetic throw or implicit returned value after
it. Graph construction uses the terminal computation directly. A helper whose
only completing outcome is an owning function return supplies that result
without a normal-completion fallback; no new VM operation is needed.

### Implementation evidence

The parser's `loops.generalStateAdmission` proof in
[`parser/proof.f.js`](../../../fjs/compiler/parser/proof.f.js) covers zero and
multiple state bindings, sequential and selected loops, snapshots and 18 state
bindings. Shared sugar proofs in
[`sugar/proof.f.js`](../../../fjs/js/ast/sugar/proof.f.js) cover binding order,
fresh locals, nested return ownership, explicit transfer targets, required
failures and state beyond the function-arity limit.

The source-output proofs in
[`source/loops/proof.f.js`](../../../fjs/edag/to_fast/source/loops/proof.f.js)
cover conditional and nested bodies, switch exits, initially skipped and
failing conditions, continue re-tests, multiple exits and following code.
They compare execution and the graph/text fixed point from the first source
parse, including the 18-state transfer and owning-return cases.

The [classic-for proofs](../../../fjs/compiler/parser/for.proof.f.js) cover
header scope and shadowing, optional clauses, update timing, nested transfers,
switch continues, owning function exits, required failures and unreachable
source checks through parsing, normalization and EDAG execution.

The [for-of proofs](../../../fjs/compiler/parser/for_of.proof.f.js) cover
array/string input, Unicode and lone surrogates, patterns and defaults, fresh
captures, source writes, zero and many state values, nested transfers and
required failures. Sugar proofs cover the callback bindings, required spread
entry and aggregate-state normalization; the
[function-text proofs](../../../fjs/compiler/serializer/function_text/proof.mjs)
compare generated source execution and stable graph/text round trips.

### Design approval

The general loop and binding extension was approved by `sergey-shandar` in
[PR #3167](https://github.com/functionalscript/functionalscript/pull/3167#issuecomment-6350745131).
The [variables approval record](../../bindings/variables/README.dev.md#design-approval)
also preserves the approval of the earlier single-variable loop subset.

Classic `for` desugaring was explicitly requested by `sergey-shandar` in the
[implementation session](https://chatgpt.com/local/01a1890d-59f3-7124-b8e8-a763dc98c003).
The [authorization and scope record](../../todo/3270-for.md#classic-for-authorization-and-scope)
quotes that request and lists the implemented header variants. No separate
formal approval comment is recorded beyond that request. The general-loop
approval above covers `while` and bindings, not classic `for`.

`sergey-shandar` explicitly requested the spread-based `for…of` implementation
in the [working session](https://chatgpt.com/local/01a19e8c-c68a-733e-86e5-9dde72899035).
The [authorization record](../../todo/3270-for.md#forof-implementation-authorization)
quotes the request. This admits the braced `const`/`let` declaration forms
above; the earlier syntax-only request did not admit iteration semantics.
