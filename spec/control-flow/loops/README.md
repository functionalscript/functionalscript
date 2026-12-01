# Loops

**Status:** implemented — nested `while`, `do…while`, classic `for` and declaration `for…of` bodies with conditionals and explicit exits

```js
export default n => {
    let value = 1;
    let steps = 0;
    while (value < n) {
        value = value * 2;
        steps = steps + 1;
    }
    return [value, steps];
};
```

`while (condition) { … }` tests its condition before each round, including the
first. A false condition skips the body; after normal completion, following
statements read the values the last round left. Conditions use the same truth
test as `?:`. No `;` follows the closing `}`.

A loop may stand at module level, in a function body, in a terminal guard's or
case's block, inside another loop or conditional arm, or after another loop.
Module loops run in initialization order,
including between named exports; earlier exported constants retain their
declared values ([modules](../../modules/README.md)). Its body holds `const`s
and `let`s, call statements, assignments and conditional blocks. A named
`let` without an initializer starts at `undefined` on each reached iteration
([variables](../../bindings/variables/README.md#declarations-without-initializers)).
It may assign zero, one or several outer variables, including parameters.
Assignments take effect in source order: a later
assignment reads the value an earlier one established. Loop-local declarations
belong to that round, and a shadowed name denotes its own binding.

## Post-test `do…while`

`do { body } while (condition);` runs the braced body at least once. Normal
completion and an owning `continue` evaluate the condition exactly once;
a falsy value ends the loop, and a truthy value starts the next iteration.
An owning `break`, `return` or `throw` leaves without evaluating the condition.
Nested loops and functions retain their own transfers. Body-local declarations
are out of scope in the condition, including when they shadow an outer name.

The trailing semicolon is optional, including before a following statement on
the same line, as JavaScript permits. Syntax AST retains the `do` statement,
its condition, written semicolon and unreachable body statements. Resolved
source uses the shared loop record with `postTest: true`; it does not move the
condition or analyze the body's control flow. The language designer approved
this lowering in the [working session](https://chatgpt.com/local/01a19f43-23cd-76b0-9836-c24644dc8019).

AST-to-FAST conversion uses the existing unconditional loop, body, conditional
break and targeted transfers. The existing resolved-step mechanism places the
condition check both at normal body completion and before an owning continue.
A continue nested in a switch still tests and, when false, breaks the loop.
No new FAST operation, generated function boundary or runtime primitive is needed.

## Classic `for`

`for (init; condition; step) { … }` uses the same loop machinery as `while`.
The initializer runs once before the first test. Each truthy test runs the
body, then the step, then the next test. A falsy test skips both the body and
step. The three header clauses are optional; an omitted condition is `true`.
Both semicolons and the body braces are required.

```js
let word = 0;
for (let i = 0; i < count; i += 1) {
    word |= input[Number(first + i)] << 8 * i;
}
```

The initializer may be one `let` or initialized `const` declaration, an
assignment, a call statement, or empty. The step may be an assignment, a call
statement, or empty. Existing pattern, assignment and call restrictions apply
to those clauses. A named `let` may omit its initializer, starting at
`undefined` before the first condition test; a pattern still requires one.
`++`, `--` and `for…in` remain separate features.
The condition is an ordinary expression. Computed property keys still require
their explicit conversion, as `Number(first + i)` does above.

A header declaration belongs to the loop: it is visible in the condition,
step and body, and ends after the loop. The body owns a nested lexical scope;
a declaration there may shadow the header binding without changing which
binding the step updates. Sequential loops may reuse the same header name.
The usual write-based capture rule applies to header bindings, so a held
function cannot capture an index reassigned by the step. A body-local const
snapshot can preserve that round's value.

An owning `continue` runs the step before testing again, including a continue
inside a conditional or switch. An owning `break`, return or throw skips the
step. A nested loop keeps its own transfers. Normal body completion and
continue each run the step exactly once.

The direct expansion is a lexical region containing the initializer followed
by `while (condition) { body; step; }`, with the same step before each owning
continue. No new graph or VM operation is needed.

## `for…of`

Braced declaration loops visit array elements or string code points:

```js
let sum = 0;
for (const item of [1, 2, 3]) {
    sum = sum + item;
}
```

The header uses `const` or `let` and the existing binding-pattern rules.
Patterns may destructure each item and use the admitted lazy defaults.
Each iteration initializes a fresh header binding; its body owns a nested
lexical scope. Header names end after the loop, and the ordinary own-reference,
shadowing and write-based capture checks apply. A `let` header can be assigned
within its iteration. A retained function may capture an unreassigned header
binding or a const snapshot, preserving that iteration's value.

The source expression runs once. The compiler then materializes `[...source]`
using the existing [spread contract](../../values/arrays/README.md#spread):
arrays preserve element order and identities; strings yield one string per
code point, including unchanged lone surrogates. For example, `"a😀"` yields
`"a"` and `"😀"`. Other FunctionalScript values fail during expansion before
any iteration binding, pattern default or body computation is evaluated.
This deliberately uses O(n) work and storage up front, even if the first
iteration exits. The source's writes take effect before initial loop state
is selected, including when its result is empty.

Normal body completion and an owning `continue` advance to the next item.
An owning `break` resumes the following statements with the current outer
values. An owning-function `return` and a throw skip those statements.
Nested loops, switches and source functions keep their existing transfer
owners. Empty input runs no body and immediately resumes following code.
A function ending with `for…of` returns `undefined` on normal completion,
including empty input; a normal conditional arm resumes its surrounding block.

Assignment-target headers, `for…in`, `for await…of` and unbraced bodies remain
outside the admitted forms. The contextual separator `of` is an ordinary
identifier elsewhere.

Normalization uses the existing structured loop inputs, results and scoped
completion transport, then emits an internal EDAG `tryFold` operation. The
iteration callback receives the item and the current aggregate state. The
exhaustion callback supplies the final state. EDAG interpretation and the
Rust backend call the common runtime implementation. JavaScript emits a native
`for…of`. See the [fold proposal](../../../doc/sergey-shandar/for-of.md).

## Loop bodies and exits

Initializers, call statements and assignment computations run when reached,
even if nothing reads their values. For example, `r = null.x; r = 1;` throws
at the first assignment. The condition runs once at every reached test, using
the preceding round's values; a failed test or body computation does not
complete the loop normally.

An `if (condition) { ... }` inside a loop executes its block when the condition
is truthy. An optional `else` block runs when it is falsy; `else if` tests the
next condition only when preceding conditions were falsy. A normally completing
selected block continues with the following statement. Assignments update the
enclosing loop's variables; an arm that leaves a variable unassigned preserves
its preceding value. Each block owns its declarations, including nested
conditional blocks.

```js
while (i < n) {
    if (i < 2) {
        sum = sum + i;
    } else if (i < 4) {
        sum = sum + 2 * i;
    } else {
        sum = sum + 3 * i;
    }
    i = i + 1;
}
```

An inner loop completes before the next statement in its enclosing block.
Its assignments update enclosing variables in source order. Declarations in
the outer body initialize again on every reached outer iteration; declarations
inside the inner body belong to each reached inner iteration. An initially
false inner condition skips only that body and leaves following statements
reachable. Inner loops may also stand in either conditional arm.

```js
while (i < n) {
    let j = 0;
    while (j < 2) {
        sum = sum + i + j;
        j = j + 1;
    }
    i = i + 1;
}
```

An unlabeled `break;` finishes the innermost loop with the values established
before it. Following statements run once after that loop. An unlabeled
`continue;` starts the next test of the innermost loop's condition with those
current values. Both skip the rest of their selected body or conditional arm,
including any enclosing conditional's remaining statements. An inner loop's
exit leaves its enclosing loop active.

```js
while (i < n) {
    i = i + 1;
    if (i === 3) { continue; }
    if (i > 5) { break; }
    sum = sum + i;
}
```

Reached initializers and assignments still run before a transfer, even when
their results are unused. Skipped statements perform no computations. Their
names, declarations and writes remain subject to the ordinary source checks,
including the write-based capture rule. A nested function owns its control
flow; its body cannot break or continue a loop in the enclosing function.
The usual semicolon insertion rules apply to the unlabeled statements.

`return value;` inside a loop finishes its owning source function, including
from either conditional arm or an inner loop. Generated loop helpers do not
intercept that return. An ordinary nested function keeps its own returns;
calling it does not return from the caller. As elsewhere, a module body cannot
return, including from a module loop.

`throw value;` evaluates its value and propagates the failure immediately.
It may occur in a function or module loop. Earlier reached work runs before
either exit, following statements perform no computations, and source legality
checks still inspect those statements. Return and throw statements follow the
same spelling and line-break rules as outside loops.

```js
export default n => {
    let i = 0;
    while (i < n || n < 0) {
        if (n < 0) { throw "negative limit"; }
        i = i + 1;
        if (i === 4) { return i * 10; }
    }
    return i;
};
```

Switch statements inside loop bodies and conditional arms evaluate their
discriminant once and test case labels lazily in source order. Cases use
braces, may share stacked labels, and must exit explicitly: no case falls
through to another. A `default` is optional and last.

A `break` exits the nearest switch or loop. Breaking a switch resumes the
statements after it with the case's current state; `continue` instead retests
the nearest enclosing loop. A nested loop owns both of its transfers.
Returns and throws retain their existing function and failure behavior.
Case-local declarations stay within their braced block, and source legality
checks still inspect the text after an exit.

```js
export default n => {
    let i = 0;
    let sum = 0;
    while (i < n) {
        i = i + 1;
        switch (i % 4) {
            case 0: { continue; }
            case 1: case 2: { sum = sum + i; break; }
            default: { sum = sum + 2 * i; break; }
        }
        sum = sum + 10;
    }
    return [i, sum];
};
```

An unmatched switch without `default` resumes with unchanged state. A case
whose path reaches its closing brace without an exit is refused. `break`
and `continue` cannot cross an ordinary nested function boundary. Direct
module switches and switch-local breaks outside loop bodies remain separate
follow-ups; a switch inside a module loop follows these same loop rules.

A zero-state loop is
admitted: `while (false) {}` finishes immediately; `while (true) {}` does not
finish. A source function called inside a body keeps its own returns and may
contain its own loops.

## A terminal unconditional loop

A final `while (true)`, `for (;;)` or `for (init; true; step)` can end a function body, including an existing
terminating guard or case block, without a following return or throw when no
source `break` targets that loop:

```js
export default n => {
    let count = n;
    while (true) {
        if (count === 0) { return count; }
        count = count - 1;
    }
};
```

The condition must be the boolean literal `true`, with parentheses allowed,
or omitted in a `for` header.
No constant folding or truthiness inference is used: `1`, `!false`, and a
reference to a constant whose value is true do not qualify. An ordinary loop
with a following return keeps its existing rules.

Only a break to this loop disqualifies it. Breaks in an inner loop or switch
target that inner construct and remain allowed. A continue cannot complete
the loop normally, and returns retain their owning function. Nested functions
own their own control flow. FAST ignores breaks after an unconditional return or throw. A break in a
conditional arm is conservatively retained, including `if (false) { break; }`;
syntax AST retains all of these statements.

Such a loop has no normal completion: an execution may return explicitly,
throw, or continue indefinitely. It cannot silently fall through and return
`undefined`. All declaration, reference and capture checks still apply to
unreachable source text. Module loops do not replace the module's required
exports or terminal throw.

Source resolution retains the loop's target identity. FAST normalization
determines whether a reachable owning break permits normal completion. Normalization uses the existing loop
operations with no normal result or false-condition exit. The loop itself ends
its FAST block; there is no synthetic throw or implicit returned value after
it. Graph construction uses the terminal computation directly. A helper whose
only completing outcome is an owning function return supplies that result
without a normal-completion fallback; no new VM operation is needed.

## Bindings and captures

The ordinary [variable rules](../../bindings/variables/README.md) apply.
Assignments to constants remain refused. A held function cannot capture a
binding reassigned anywhere in its scope, including after the capture or in an
unreachable loop. Use a snapshot to preserve the value of a particular round:
`const snapshot = value; const read = () => snapshot;`. A function called where
it is written may read the current variable, as in
`value = (() => value + 1)();`. A direct call normalized to an
[expression block](../../bindings/variables/README.md#expression-block-assignments)
may also assign enclosing variables; a call that retains its ordinary
invocation boundary cannot. A never-reassigned `let` or parameter is capturable.

## Normalization and output

Ordinary condition-controlled loops use the recursive EDAG helper. Shared source binding facts select the outer
mutable bindings read or written by the loop, in declaration-introduction
order. These become explicit FAST input and normal-result signatures, with no
fixed-parameter limit on loop state. Immutable outer values remain references;
local declarations stay in the body. Each iteration transfers the current
values simultaneously after its source assignments have run in order. Explicit
`continue` supplies those current loop inputs; explicit `break` supplies the
current normal results. Source admission resolves the target, and sugar packs
the state through the existing FAST transfers.

Loop parameters initialize from the current values at the loop's execution
point. Normal completion supplies their latest values once to the following
statements. Source binding analysis selects the state; graph conversion
consumes the explicit signatures. The [structured loop construction contract](../../../fjs/edag/from_fast/loops.md)
owns helper construction, completion propagation and graph identities.

For a literal `true` condition and an explicit exit from that loop, sugar uses
the body directly instead of adding an unreachable false-condition arm. This
includes an owning-function return or statement throw in a nested loop. An
inner loop's own `break` or `continue`, or a nested function's exits, do not
exit an enclosing loop. Loops without their own explicit exits keep their
established graph shape.
Conditional blocks supply explicit FAST results for the union of enclosing
bindings assigned by normally completing arms, in declaration-introduction
order. Both arms start with the same incoming values. A normally completing arm
supplies its latest versions; an unchanged binding retains its preceding value.
An abrupt arm retains its loop transfer, owning return or thrown value instead.
Later statements read the selected normal results. An omitted `else` supplies
the incoming values.

The established scalar shape keeps its recursive graph and exact graph round
trip. General state uses the shared aggregate helper. Source serialization
round trips through the same graph conversion and stabilizes under its declared
normalization, rather than preserving the written variable names or count.

Source `.js`/`.mjs`, code-only JavaScript/function text and Rust emit eligible
aggregate helpers with plain or conditional bodies as loops and run with bounded
stack. Required condition computations run at every reached test. Normal loop
completion supplies its results once; a return or throw bypasses the normal
continuation. Result closures capture immutable final values. The source
spelling can introduce a scalar helper boundary on its first round trip; its
normalized graph and canonical text then stabilize. Existing scalar source
output retains its graph and bounded-stack spelling, including loops that read
an unchanged outer mutable value. The
[output contract](../../../fjs/edag/to_fast/source/loops/README.md)
records the eligible helper shape and recursive fallback for other graphs.

## Implementation evidence

The parser's `loops.generalStateAdmission` proof in
[`parser/proof.f.mjs`](../../../fjs/compiler/parser/proof.f.mjs) covers zero and
multiple state bindings, sequential and selected loops, snapshots and 18 state
bindings. Shared sugar proofs in
[`sugar/proof.f.mjs`](../../../fjs/js/ast/sugar/proof.f.mjs) cover binding order,
fresh locals, nested return ownership, explicit transfer targets, required
failures and state beyond the function-arity limit.

The source-output proofs in
[`source/loops/proof.f.mjs`](../../../fjs/edag/to_fast/source/loops/proof.f.mjs)
cover conditional and nested bodies, switch exits, initially skipped and
failing conditions, continue re-tests, multiple exits and following code.
They compare execution and the graph/text fixed point from the first source
parse, including the 18-state transfer and owning-return cases.

The [classic-for proofs](../../../fjs/compiler/parser/for.proof.f.mjs) cover
header scope and shadowing, optional clauses, update timing, nested transfers,
switch continues, owning function exits, required failures and unreachable
source checks through parsing, normalization and EDAG execution.

The [for-of proofs](../../../fjs/compiler/parser/for_of.proof.f.mjs) cover
array/string input, Unicode and lone surrogates, patterns and defaults, fresh
captures, source writes, zero and many state values, nested transfers and
required failures. Sugar proofs cover the callback bindings, required spread
entry and aggregate-state normalization; the
[function-text proofs](../../../fjs/compiler/serializer/function_text/proof.mjs)
compare generated source execution and stable graph/text round trips.

## Design approval

The general loop and binding extension was approved by `sergey-shandar` in
[PR #3167](https://github.com/functionalscript/functionalscript/pull/3167#issuecomment-6350745131).
The [variables approval record](../../bindings/variables/README.md#design-approval)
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

## Examples

The compiler demo offers the programs `loops` in
[`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example:
the least power of two not below the input, together with the number of steps.
It shows the expression graph (EDAG), Rust and WebAssembly output. Run calls the
default export with `5` and `100`, as JavaScript and WebAssembly, and returns
`[8, 3]` and `[128, 7]`.

## Reference

- ECMA-262: [The while statement](https://tc39.es/ecma262/#sec-while-statement)
- ECMA-262: [The for statement](https://tc39.es/ecma262/#sec-for-statement)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/while>
