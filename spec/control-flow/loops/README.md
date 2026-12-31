# Loops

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

## `while`

`while (condition) { … }` tests its condition before each round, the first
included:

- a false condition skips the body;
- after normal completion, following statements read the values the last round
  left;
- conditions use the same truth test as `?:`;
- no `;` follows the closing `}`.

### Where a Loop Stands

- at module level, where module loops run in initialization order, between named
  exports included, and earlier exported constants keep their declared values
  ([modules](../../modules/README.md));
- in a function body;
- in a terminal guard's or a case's block;
- inside another loop or a conditional arm, or after another loop.

### What a Body Holds

A body holds `const`s and `let`s, call statements, assignments and conditional
blocks.

- A named `let` without an initializer starts at `undefined` on each reached
  iteration ([variables](../../bindings/variables/README.md#declarations-without-initializers)).
- A body may assign zero, one or several outer variables, parameters included.
- Assignments take effect in source order: a later assignment reads the value an
  earlier one established.
- Loop-local declarations belong to that round, and a shadowed name denotes its
  own binding.

## Post-test `do…while`

`do { body } while (condition);` runs the braced body at least once.

| Body ends with | Then |
|----------------|------|
| normal completion, or an owning `continue` | the condition is evaluated exactly once: falsy ends the loop, truthy starts the next iteration |
| an owning `break`, `return` or `throw` | the loop is left without evaluating the condition |

- Nested loops and functions keep their own transfers.
- Body-local declarations are out of scope in the condition, even when they
  shadow an outer name.
- The trailing `;` is optional, even before a following statement on the same
  line, as JavaScript permits.

## Classic `for`

`for (init; condition; step) { … }` uses the same loop machinery as `while`:

```js
let word = 0;
for (let i = 0; i < count; i += 1) {
    word |= input[Number(first + i)] << 8 * i;
}
```

1. The initializer runs once, before the first test.
2. Each truthy test runs the body, then the step, then the next test.
3. A falsy test skips both the body and the step.

### The Header

| Clause | May be |
|--------|--------|
| initializer | one `let` or initialized `const` declaration, an assignment, a call statement, or empty |
| condition | an ordinary expression, or empty, which is `true` |
| step | an assignment, a call statement, or empty |

- Both semicolons and the body braces are written.
- Existing pattern, assignment and call rules apply to the clauses.
- A named `let` may omit its initializer, starting at `undefined` before the first
  test; a pattern still has one.
- Computed property keys still need their explicit conversion, as
  `Number(first + i)` does above.
- The initializer holds an [`in`](../../operators/in/README.md) only inside
  parentheses or another bracket, or in a conditional's middle arm:
  `for (let i = ("a" in o) ? 0 : 1; …)`. JavaScript's grammar forbids the
  operator anywhere else in that clause, where `for (k in o)` begins its other
  loop, so `for (let i = "a" in o ? 0 : 1; …)` is a syntax error there and is
  refused here, at the `in`. The condition and the step have no such rule.

### Scope

- A header declaration belongs to the loop: it is visible in the condition, step
  and body, and ends after the loop.
- The body owns a nested lexical scope. A declaration there may shadow the header
  binding without changing which binding the step updates.
- Sequential loops may reuse the same header name.
- The usual write-based capture rule applies to header bindings, so a held
  function does not capture an index the step reassigns. A body-local `const`
  snapshot keeps that round's value.

### Transfers

| Transfer | Step |
|----------|------|
| normal body completion | runs exactly once |
| an owning `continue`, also inside a conditional or a switch | runs before testing again |
| an owning `break`, `return` or `throw` | skipped |

A nested loop keeps its own transfers.

The direct expansion is a lexical region holding the initializer, then
`while (condition) { body; step; }`, with the same step before each owning
`continue`.

### Not Supported Yet

`++`, `--` and `for…in` are separate features.

## `for…of`

Braced declaration loops visit array elements or string code points:

```js
let sum = 0;
for (const item of [1, 2, 3]) {
    sum = sum + item;
}
```

### The Header

- It uses `const` or `let` and the existing binding-pattern rules. Patterns may
  destructure each item and use the admitted lazy defaults.
- Each iteration initializes a fresh header binding; the body owns a nested
  lexical scope.
- Header names end after the loop, and the ordinary own-reference, shadowing and
  write-based capture checks apply.
- A `let` header can be assigned within its iteration.
- A retained function may capture an unreassigned header binding or a `const`
  snapshot, keeping that iteration's value.
- `of` is an ordinary identifier elsewhere.

### The Source

The source expression runs once. Writes in it take effect before the initial loop
state is selected, empty input included.

| Source | Traversed |
|--------|-----------|
| an array | directly |
| a string | as an array of its code points, lone surrogates kept |
| another iterable value | through the [spread contract](../../values/arrays/README.md#spread), before the first iteration |
| a value that is not iterable | throws |

### Transfers

| Transfer | Then |
|----------|------|
| normal body completion, or an owning `continue` | the next item |
| an owning `break` | the following statements, with the current outer values |
| an owning-function `return`, or a `throw` | skips the following statements |
| empty input | no body; the following code resumes at once |

- Nested loops, switches and source functions keep their existing transfer
  owners.
- A function ending with `for…of` returns `undefined` on normal completion, empty
  input included; a normal conditional arm resumes its surrounding block.

### Not Supported Yet

Assignment-target headers, `for…in`, `for await…of` and unbraced bodies.

## Loop Bodies and Exits

### Evaluation

- Initializers, call statements and assignment computations run when reached,
  even if nothing reads their values: `r = null.x; r = 1;` throws at the first
  assignment.
- The condition runs once at every reached test, with the preceding round's
  values.
- A failed test or body computation does not complete the loop normally.

### Conditionals in a Loop

An `if (condition) { ... }` inside a loop runs its block when the condition is
truthy. An optional `else` block runs when it is falsy; `else if` tests the next
condition only when the preceding conditions were falsy.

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

- A normally completing selected block continues with the following statement.
- Assignments update the enclosing loop's variables; an arm that leaves a
  variable unassigned keeps its preceding value.
- Each block owns its declarations, nested conditional blocks included.

### Nested Loops

An inner loop completes before the next statement in its enclosing block.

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

- Its assignments update enclosing variables in source order.
- Declarations in the outer body initialize again on every reached outer
  iteration; declarations in the inner body belong to each reached inner
  iteration.
- An initially false inner condition skips only that body and leaves following
  statements reachable.
- Inner loops may also stand in either conditional arm.

### `break` and `continue`

```js
while (i < n) {
    i = i + 1;
    if (i === 3) { continue; }
    if (i > 5) { break; }
    sum = sum + i;
}
```

| Statement | Effect on the innermost loop |
|-----------|------------------------------|
| `break;` | finishes it with the values established before it; the following statements run once after that loop |
| `continue;` | starts its next test with those current values |

- Both skip the rest of their selected body or conditional arm, the remaining
  statements of any enclosing conditional included.
- An inner loop's exit leaves its enclosing loop active.
- Reached initializers and assignments still run before a transfer, even when
  their results are unused. Skipped statements perform no computations, but their
  names, declarations and writes stay under the ordinary source checks, the
  write-based capture rule included.
- A nested function owns its control flow.
- The usual semicolon insertion rules apply.

### `return` and `throw`

- **`return value;`** inside a loop finishes its owning source function, also
  from either conditional arm or an inner loop. Generated loop helpers do not
  intercept that return. An ordinary nested function keeps its own returns;
  calling it does not return from the caller.
- **`throw value;`** evaluates its value and propagates the failure at once, in a
  function or a module loop.
- Earlier reached work runs before either exit; following statements perform no
  computations, and source legality checks still inspect them.
- Both follow the same spelling and line-break rules as outside loops.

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

### `switch` in a Loop

A switch inside a loop body or a conditional arm evaluates its discriminant once
and tests case labels lazily, in source order.

- Cases use braces, may share stacked labels, and exit explicitly: no case falls
  through to another.
- A `default` is optional and last.
- An unmatched switch without `default` resumes with unchanged state.
- Case-local declarations stay within their braced block, and source legality
  checks still inspect the text after an exit.

| Transfer | Effect |
|----------|--------|
| `break` | exits the nearest switch or loop; breaking a switch resumes the statements after it with the case's current state |
| `continue` | retests the nearest enclosing loop |
| `return`, `throw` | their usual function and failure behaviour |

A nested loop owns both of its transfers. A switch inside a module loop follows
these same loop rules.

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

#### Not Supported Yet

Direct module switches, and switch-local breaks outside loop bodies.

### Edge Cases

- A zero-state loop is admitted: `while (false) {}` finishes at once;
  `while (true) {}` does not finish.
- A source function called inside a body keeps its own returns and may contain
  its own loops.

## A Terminal Unconditional Loop

A final `while (true)`, `for (;;)` or `for (init; true; step)` can end a function
body, an existing terminating guard or case block included, with no following
`return` or `throw`, when no source `break` targets that loop:

```js
export default n => {
    let count = n;
    while (true) {
        if (count === 0) { return count; }
        count = count - 1;
    }
};
```

### The Condition

The condition is the boolean literal `true`, parentheses allowed, or omitted in a
`for` header. No constant folding or truthiness inference is used: `1`, `!false`,
and a reference to a constant whose value is true do not qualify. An ordinary loop
with a following return keeps its existing rules.

### What Disqualifies It

| Inside the loop | Disqualifies |
|-----------------|--------------|
| a `break` to this loop | yes |
| a `break` in a conditional arm, even `if (false) { break; }` | yes: counted conservatively |
| a `break` in an inner loop or switch | no: it targets that construct |
| a `break` after an unconditional `return` or `throw` | no: ignored |
| a `continue` | no: it cannot complete the loop normally |
| a `return` | no: it keeps its owning function |

Nested functions own their own control flow.

### No Normal Completion

Such a loop has no normal completion: an execution may return explicitly, throw,
or continue indefinitely. It cannot fall through silently and return `undefined`.

- All declaration, reference and capture checks still apply to unreachable source
  text.
- Module loops do not replace the module's required exports or terminal throw.

## Bindings and Captures

The ordinary [variable rules](../../bindings/variables/README.md) apply:

- a never-reassigned `let` or parameter is capturable;
- a snapshot keeps the value of a particular round:
  `const snapshot = value; const read = () => snapshot;`;
- a function called where it is written may read the current variable:
  `value = (() => value + 1)();`;
- a direct call normalized to an
  [expression block](../../bindings/variables/README.md#expression-block-assignments)
  may also assign enclosing variables; a call that keeps its ordinary invocation
  boundary does not.

## Normalization and Output

### Loop State

Ordinary condition-controlled loops use the recursive EDAG helper.

- Shared source binding facts select the outer mutable bindings the loop reads or
  writes, in declaration-introduction order. These become explicit FAST input and
  normal-result signatures, with no fixed-parameter limit on loop state.
- Immutable outer values stay references; local declarations stay in the body.
- Each iteration transfers the current values simultaneously, after its source
  assignments have run in order.
- An explicit `continue` supplies those current loop inputs; an explicit `break`
  supplies the current normal results. Source admission resolves the target, and
  sugar packs the state through the existing FAST transfers.
- Loop parameters initialize from the current values at the loop's execution
  point. Normal completion supplies their latest values once to the following
  statements.
- Source binding analysis selects the state; graph conversion consumes the
  explicit signatures. The structured loop construction contract owns helper
  construction, completion propagation and graph identities.

### Literal `true` Loops

For a literal `true` condition and an explicit exit from that loop, sugar uses the
body directly instead of adding an unreachable false-condition arm. This includes
an owning-function return or a statement throw in a nested loop. An inner loop's
own `break` or `continue`, or a nested function's exits, do not exit an enclosing
loop. Loops without their own explicit exits keep their established graph shape.

### Conditional Blocks

Conditional blocks supply explicit FAST results for the union of enclosing
bindings that normally completing arms assign, in declaration-introduction order.

- Both arms start with the same incoming values.
- A normally completing arm supplies its latest versions; an unchanged binding
  keeps its preceding value.
- An abrupt arm keeps its loop transfer, owning return or thrown value instead.
- Later statements read the selected normal results.
- An omitted `else` supplies the incoming values.

### Outputs

The established scalar shape keeps its recursive graph and exact graph round trip.
General state uses the shared aggregate helper. Source serialization round trips
through the same graph conversion and stabilizes under its declared
normalization, rather than keeping the written variable names or count.

Source `.js`/`.mjs`, code-only JavaScript/function text and Rust emit eligible
aggregate helpers with plain or conditional bodies as loops, and run with bounded
stack:

- required condition computations run at every reached test;
- normal loop completion supplies its results once; a return or throw bypasses
  the normal continuation;
- result closures capture immutable final values;
- the source spelling can introduce a scalar helper boundary on its first round
  trip; its normalized graph and canonical text then stabilize;
- existing scalar source output keeps its graph and bounded-stack spelling, loops
  that read an unchanged outer mutable value included.

The output contract records the eligible helper shape and the recursive fallback
for other graphs.

## Examples

The first example above, called with `5`, returns `[8, 3]`; called with `100`, `[128, 7]`.

## Reference

- ECMA-262: [The while statement](https://tc39.es/ecma262/#sec-while-statement)
- ECMA-262: [The for statement](https://tc39.es/ecma262/#sec-for-statement)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/while>
