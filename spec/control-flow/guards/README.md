# Bodies and Guards

```js
export const sign = n => {
    if (n < 0) { return -1; }
    if (n > 0) { return 1; }
    return 0;
};
```

## Body Constants

A body `const` is the body's, and binds as a module's does, a module being a
function too ([a module is a function](../../modules/README.md)):

- it names a value the `return` and the statements after it may use;
- it is written once, and is not in its own initializer's scope, except that a
  function that is the whole initializer has the name as its own, as a module
  `const`'s does;
- the parameters are names of the body too, so a `const` does not take one;
- it may take a name a scope around it binds, shadowing it as in JavaScript.

It is evaluated as a module's is, as its own statement, at every call, whether or
not the `return` reaches it ([shared values](../../bindings/constants/README.md)):
`() => { const x = null.x; return 1; }` loads, and throws when called, as in
JavaScript.

```js
export default (...args) => {
    const first = args[0];
    const pair = [first, first];
    return [pair, pair];
};
```

`pair` is one array however many references reach it, as a module `const` is one
value, which is the whole reason a body has them.

### Not Supported Yet

A forward reference inside a body: a body `const` that takes a name the body has
already read from outside, before the `const` or in its own initializer, is
refused (`capture shadowed`) rather than compiled to another value. JavaScript
resolves every reference in the body to the body's `const`, a read before its
declaration throwing and a function written earlier reading it once called, where
this compiler would read the capture. It is no restriction of the language;
nothing leaks through it.

## The Body

The body is an expression or a block, and `value` and `{ return value; }` denote
the same function.

- **As an expression** the body is any value except a bare object literal: after
  `=>` JavaScript reads `{` as a block, so the object is written in parentheses,
  `(...args) => ({ a: 1 })`, as in JavaScript
  ([grouping](../../operators/grouping/README.md)).
- **A block** keeps its written statements in order.
- **A function whose end is reached** returns `undefined`, an empty body included.
- **A bare `return;`**, or `return` followed by the closing brace, means
  `return undefined`.
- **`return` with an operand** has the operand on the same line.

### Statements After a Terminator

Statements after a `return`, a `throw`, a terminal conditional or a loop are kept:
source binding and capture checks still apply to them, and computations that
cannot run are discarded.

- A function gets `return undefined` only where it can complete normally.
- An `if` whose arms both terminate, and an unconditional loop with no reachable
  owning `break`, are terminal and need no fallback return.

## A Function Called Where It Is Written

A parameterless function called where it is written, with no arguments, denotes
its body where the call stands. It is the idiom for a `const` inside an
expression, such as an arm of a conditional, where no statement can stand:

```js
a ? (() => { const x = f(); return [x, x]; })() : 4
```

This lowers to the arm holding `[x, x]`, with `x` one shared node, and no function
and no call.

- **Nothing observes the function.** It is called once and compared with
  nothing, so it mints no identity the program could see.
- **Its body evaluates exactly once,** where the call stands. A slot of its frame
  is the enclosing scope's own node, so what the body shares stays shared and
  nothing else is.
- **An unreached body `const`** is evaluated where the call stands, as in
  JavaScript. In the graph it is anchored at the nearest position that opens a
  block, the scope's root or a lazy operand ([operators](../../operators/README.md)),
  where JavaScript's own semantics can tell no difference under the
  [failure contract](../../principles/README.md#failure-is-one-outcome).
- **`(() => [1, 2])()` is `[1, 2]`,** and a module holding either hashes the same.
- **An unused alias,** `const x = c;` and nothing more, is no slot of its frame,
  in a body or in a call inlined into one. The alias is dropped, and the scope's
  `const` is anchored as one nothing reaches.

What stays a call:

| Call | Why |
|------|-----|
| `(() => 1)(null.x)` | it has an argument to evaluate |
| a function with a parameter | it binds a name |
| a body reading its own rest array | it names what the enclosing scope does not hold |

### The Writer Uses It in Reverse

A value shared under one lazy operand alone, which no `const` of the scope could
hold without evaluating it whatever the operator decides, is written in a block
opened at the operand, which reads back as the operand:

```js
a ? (() => { const $0 = [1]; return [$0, $0]; })() : 4
```

Round-tripping through that writer keeps the graph, not the text: the function
written in the source is gone from both.

## `throw`

`throw value;` ends a block as `return value;` does, and a function whose body
ends in it fails at every call. It is the one failure outcome the language has
([failure is one outcome](../../principles/README.md#failure-is-one-outcome)),
reached on purpose: a panic on a broken invariant, not an expected error, which
travels as a value.

```js
export const todo = () => { throw "not implemented"; };
export const checked = (n) => {
    const half = n / 2;
    throw ["not yet", half];
};
```

Everything else about it is JavaScript's, read as `return` is:

- the value is any expression, evaluated first, so `throw f(x)` calls `f` before
  failing;
- `throw` and its value share a line;
- nothing in the language catches the value, so the language promises the
  failure and not the payload, which an executor carries out of band for a human
  or a test runner to read.

### In the Graph

The body lowers to the node `['throw', v]`, an operation of one operand that
always fails. It follows the positional laziness every operator has:

| Position | `throw` |
|----------|---------|
| eager | evaluated, and fails |
| lazy: an arm of `?:`, the right operand of `&&`, `\|\|` or `??` | established only where JavaScript would establish it: `c ? 1 : (() => { throw 0; })()` is `1` under a true `c` |

### In the Outputs

| Output | Writes |
|--------|--------|
| FunctionalScript, in a terminating position (a block's or [the module's](../../modules/README.md)) | the statement it came from |
| FunctionalScript, anywhere else | `(() => { throw v; })()`, the call of a function that throws |
| EDAG | the node |
| Rust | code that fails as the VM fails ([output](../../command-line/output/README.md)) |

`(() => { throw v; })()` is JavaScript's one spelling of an expression that fails,
and FunctionalScript itself: the front end inlines the call, so the text reads
back as the node it was written from and fails at the same point. That is the
writer's spelling, not a second source form: `throw` is a statement only, and an
expression that must fail goes through a function that throws, as in JavaScript.

## Guards

A terminating `if (condition) block` is a guard:

```js
export const unwrap = r => {
    if (r[0] === 'error') { throw r[1]; }
    return r[1];
};
```

- **Where:** a statement of a block body, standing where a `const` may, any number
  of times before the body's terminating statement.
- **Its block** is a block as above: any number of statements, then a `return`, a
  `throw`, a switch with a `default` ([switch](../switch/README.md)), or a
  [terminal unconditional loop](../loops/README.md#a-terminal-unconditional-loop).
  So the branch never completes normally.
- **What runs when the condition is falsy:** the statements after the guard, up
  to and including the body's own terminator.
- **The condition** is any expression, evaluated where the statement stands and
  tested as `?:` tests its condition.
- **Form:** braces, no `else`, and no `;` after the `}`, as in JavaScript. The next
  statement may share the guard's line.

Conditional joins and early returns are [below](#normally-completing-conditionals).

### Not Supported Yet

An unbraced consequent, `if (c) return v;`, and an `if` at module level.

### A Guard Is a Conditional

The guard is syntactic sugar over the conditional and adds no node:

| Body | Denotes |
|------|---------|
| `s… if (c) B rest` | `c ? (() => B)() : (() => rest)()` |
| `if (a) { const x = [1]; return [x, x]; } return 0;` | `a ? (() => { const x = [1]; return [x, x]; })() : 0`, one graph and one hash: `['?:', a, ['[]', [x, x]], 0]` with `x` one shared node |

A second guard nests as the alternate of the first.

### Where a `const` Lives

Where a `const` lives is which edges reach it:

| Place | Reached | Example |
|-------|---------|---------|
| before the guard | from the scope, evaluated eagerly as JavaScript evaluates it before the condition ([anchoring](../../operators/anchoring/README.md)) | `const a = [1]; if (m) { return a; } return 0;` is `[',', [a, ['?:', m, a, 0]]]` |
| in the guard's block, or after the guard | from its arm alone, evaluated only when JavaScript would evaluate it | `if (a) { throw 1; } const y = [2]; return y;` is `['?:', a, ['throw', 1], ['[]', [2]]]` |
| unused, after the guard | anchored at the alternate's comma, never at the function's root | `const z = [2]` there is `[',', [z, 1]]` |

`m ? a : a` is not folded to `a`: the condition is an evaluation of its own that
may fail.

### Names After a Guard

The statements after a guard are JavaScript's one block with the ones before it.
The guard's block is a block of its own, and may shadow a name the outer block
binds.

### In the Outputs

For this terminating-guard profile, the FunctionalScript writer spells the
conditional, and an arm that holds a `const` or a `throw` as the block opened at
the operand, so the guarded body reads back as the same graph. The EDAG output
carries the `?:`, and the Rust output prints it as it prints any conditional.

## Normally Completing Conditionals

An ordinary function also admits a braced `if` whose selected arm can finish
normally, with an optional braced `else`. A path may instead return from the
owning function:

```js
export default (condition, f) => {
    let a = 0;
    if (condition) { a += 2; }
    return f(a);
};
```

1. The condition is evaluated once, then only the selected arm runs.
2. Both arms start from the binding values established after the test.
3. The arms may assign at most one binding declared outside them; their normal
   results select its latest value for following statements.
4. An arm that does not assign it, or an omitted `else`, supplies its incoming
   value.
5. Following work such as `f(a)` runs once, after that join.

This uses the existing FAST branch results and adds no EDAG operation.

### Scope

- Each arm has its own lexical scope. Its declarations and snapshots stay local,
  while an assignment to an outer variable establishes the version used after the
  `if`.
- Assignments to branch-local variables do not count as outer writes.
- The usual declaration, `const` and capture checks still apply, unselected
  syntax included.
- The one-outer-binding limit counts writes on returning paths too.

### Partly Returning Arms

A partly returning arm bypasses the normal join and the following work:

```js
export default (a, m, f, g) => {
    if (a) {
        const x = f();
        m = x.a;
        if (x.b) { return x.c; }
    }
    return g(m);
};
```

| `a` | `x.b` | Result |
|-----|-------|--------|
| false | | `g` receives the incoming `m` |
| true | false | `g` receives `x.a` |
| true | true | returns `x.c`, and skips `g` |

The read of `x.a` stays required even on the returning path. Only normal paths
supply the joined binding version and reach the one following `g` call.

### Nesting

- Nested conditionals and loops keep their lexical scopes.
- Loop-local `break` and `continue` keep their targets; an owning return bypasses
  those loops and finishes its original function.
- A nested ordinary function keeps its own return owner and does not return from
  the surrounding function.
- Selected expressions can still fail, and an unselected arm performs none of its
  work.
- Standalone terminating throw guards keep their own admission.

### Not Supported Yet

- Explicit throws within the arms of this mixed-arm profile, nested guards and
  loops included.
- Joins that assign several outer bindings.

## Examples

```js
export default (...a) => {
    const n = a[0];
    if (n < 0) { return "negative"; }
    if (n > 0) { return "positive"; }
    return "zero";
};
```

Called with `-5` it returns `"negative"`; called with `0`, `"zero"`; called with `7`, `"positive"`.

## Reference

- ECMA-262: [The if statement](https://tc39.es/ecma262/#sec-if-statement), [The return statement](https://tc39.es/ecma262/#sec-return-statement), [The throw statement](https://tc39.es/ecma262/#sec-throw-statement)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/if...else>
