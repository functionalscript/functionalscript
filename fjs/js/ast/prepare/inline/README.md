# A function used once in its caller

A function that is used only once is inlined
([the decision](../../../../compiler/todo/terminal-loops.md#a-function-used-once-is-inlined)):
its body stands where its one call stood, with no closure made and nothing
called. This is a step of [common preparation](../README.md), on normalized
FAST, before anything else. The graph is not changed by it and holds every
function it held.

```js
(a, o) => {
    const pick = (x, y) => { const s = x + a; return [s, y] }
    return pick(o.p, 7)
}
```

is prepared for code as

```js
(a, o) => {
    const x = o.p
    const s = x + a
    return [s, 7]
}
```

- A read of a capture is a read of what was captured, in the body and in the
  captures of the functions it makes.
- A parameter is its argument. One with no argument is `undefined`.
- The function's `return` is the value of the call.
- The function's definition is gone.

A loop's function is where this matters most. Graph construction has no loop
of its own, so it makes a function of every loop that is not its function's
own
([helper construction](../../../../edag/from_fast/README.md#helper-construction)),
and that function reaches preparation as a helper its owner defines and calls
once:

```js
(few, xs) => {
    const loop = (size, top) => { /* a loop over `size` and `top`, reading `few` */ }
    return loop(0, xs)
}
```

Inlined, the loop is its owner's, entered with the arguments:

```js
(few, xs) => {
    let size = 0
    let top = xs
    while (true) { /* the same body */ }
}
```

Two profiles share the rule. They differ in which functions they take and in
where a call may stand.

## Every function, wherever its call stands: Rust and function text

`_inlineOnceIn(block)` and `_inlineOnce(function)` take every function that
is used once.

### What is used once

A function is used once where it is a required definition that is read once,
and that read is the callee of a call. Nothing but the call can then see the
function: not its identity, its `length` or its text. Two shapes have a body
to stand where the call stood:

- **a function that is a loop**: the function graph construction makes of a
  loop, one statement loop over its own parameters in their order whose one
  result it returns
  ([canonical invocation roots](../../../../edag/from_fast/loop/root/README.md)),
  called with as many arguments as it has parameters;
- **any other function whose one `return` is the exit of its body**, called
  with no more arguments than it has parameters. Graph construction writes
  every function that is no loop this way: an early `return` in the source
  is a conditional in the graph.

### Where the body stands

| The call | The body |
|---|---|
| all of a `return` | its statements before it; the `return` returns its value |
| all of a required definition | its statements before it; the definition names its value |
| an operand, an argument, a lazy definition, a `throw`, an exit of a loop | a block in its place that holds its statements and yields its value |

A body of no statement is its value, with no block. Preparation gives a
block that holds statements its place in the statement flow, earlier
operands first ([result blocks](../README.md#common-fast-preparation)).

So a loop is a loop of its function in each of these:

- a second loop after a first, which stands at the first one's exit;
- a loop in the body of another loop, or in a function that calls itself in
  tail position, which is a loop already;
- a loop in a branch, or in one arm of a conditional that joins after it;
- a loop of several breaks with code after it;
- a loop of more state values than a function has parameters, whose helper
  takes them as one array.

### What a name is read as

A primitive, an input of the function and a required definition are read in
place of the capture or the parameter bound to them. Anything else is
established once, under the inlined function's own name for it:

- a capture where the function was made, as making it established it;
- an argument where the function was called, before the body, in the
  arguments' order.

A lazy definition is established at its first read, and the function's
definition or its call demanded it where it stood. A result of a block, a
conditional or a loop may be a variable its statement assigns. An expression
is computed once.

### In the function that captures it

A function is often not called where it is defined, but in a function made
there:

```js
const step = x => x + 1        // read once: captured by the function below
export default n => step(n)    // which calls it once
```

Where the one read of a function is a capture of one function, whose body
calls it once, its body stands in that function. Its own captures, each of
which must be readable in place, become captures of the function it stands
in. This is the shape `fjs compile` gives every function that reads nothing
of its caller: such a function is a constant of the module
([precomputation](../../../../edag/todo/precompute-closed-nodes.md)), which
the function that calls it captures.

A constant that needs another is a block of the two: the function it
captures, then the function itself. Once the first stands in the second the
block is left with no statement, and such a block is its value. The constant
is then the definition of a function, written where it is used in its turn,
so a chain of constants each used once by the next is one function.

### A function's text is its own

[Function text](../../../../edag/function-text.md) is of a function's own
code and of no value it captures. A function that took in the body of one it
captured keeps, in `text`, the function it was, with its captures as slots
that hold no value. Preparation prepares that function alone, as function
text is prepared, and the text writer writes it, so the text is the one
every other host gives: `n => step(n)` above is `($1)=>$0($1)` wherever it
is asked.

A function defined and called in the same body is part of that body's code,
and the text of the body's function holds it inlined in every host.

### Innermost first, a round at a time

Every function a block holds is written this way before the block is, so a
body that is written into another brings no function of one use with it, and
functions nest to any depth.

A body is then written a round at a time. A round reads the body's own
regions once for how each function they define is used: how often it is
read, by which calls and by the captures of which functions. It takes those
functions in the order they are defined, so a function holds what it
captured before it is written anywhere itself, and makes every change in one
walk of the body's own blocks and one of its own values. No walk enters the
body of a function that stays one.

A function that takes another in is named in the round by its body, not by
itself. The walk writes a function's captures before it reaches the
function, and a capture may be something the same round writes, the one call
of another function for one. The function the walk reaches is then another
object, with the body it had: it is replaced as that body's function, and
each capture that was its own is the capture as written.

The next round sees what that one brought. A function passed as an argument
is called by name once the function it was passed to is written, and is
written then. The rounds end, since each takes a function away, and a body
of many functions costs what reading it does
([measured](../../../../compiler/todo/terminal-loops.md#a-function-used-once-is-inlined)).

## A loop at its function's exit: FJS source

`_inlineLoop(function)` writes one function: a loop that is a required
definition among the body's own statements, whose one call the function
returns, every capture of which the loop reads in place. Source preparation
then writes the loop with a `return` at each exit
([source loop preparation](../README.md#source-loop-preparation)), and the
text reads back as the graph it was written from: graph construction makes
the same helper of the loop, with the same arguments.

Every other function stays a function in source output. That is the graph's
own spelling: the graph holds a function there, and FJS output does not
leave a loop with `break`
([terminal loops](../../../../compiler/todo/terminal-loops.md#a-function-used-once-is-inlined)).

## What keeps its function

- **It is read anywhere else**: called twice, passed, returned, or captured
  by two functions.
- **It is not a required definition**: a lazy one, a parameter, a member of
  an object, a conditional of two functions.
- **It has a rest parameter, a self binding or a group.** A function that
  calls itself is not used once.
- **Its body has no one value to stand for the call**: it leaves by an exit
  that is no `return`, or returns from more than the end of its body.
- **The call spreads an argument**, passes more arguments than the function
  has parameters, or, for a function that is a loop, another count than it
  takes.
- **It is captured, and one of its own captures may not be read in place**,
  or the function that captures it does not call it once: one that passes it
  on, or holds it for a function made inside it, keeps it.
- **The function it would stand in would become a loop over its own
  parameters.** `(a, b) => loop(a, b)` with nothing read from `a` or `b` in
  the body would be written as a loop entered with the function's
  parameters, which reads back as the loop's function and not as the caller
  of one. Where a round would leave such a function, the last function it
  took among the body's own statements keeps its definition and its call,
  and every other is written: a helper still takes the function it
  captured. A function that is such a loop already takes the loops of its
  helpers.

## With constants precomputed

`fjs compile` writes from a module's value, in which the closed nodes of a
function are constants of the module. The constants of a function are
declared in the order its graph reaches them, a helper before its arguments.
A loop's text reads its entry values first. Where an entry value and a value
the body reads are both constants, the first FJS output declares them in the
graph's order and the output of that in the text's; the second is its own
output. Nothing but the order of two `const` declarations differs
([`loop-output.proof.f.js`](../../../../compiler/loop-output.proof.f.js)).
