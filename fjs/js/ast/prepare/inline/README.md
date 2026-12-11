# A loop helper as a loop of its caller

A function that is used only once is inlined
([the decision](../../../../compiler/todo/terminal-loops.md#a-function-used-once-is-inlined)),
and a loop's function is the first. Graph construction has no loop of its
own, so it makes a function of every loop that is not its function's own
([helper construction](../../../../edag/from_fast/README.md#helper-construction)),
and that function reaches [common preparation](../README.md) as a helper its
owner defines and calls once:

```js
(few, xs) => {
    const loop = (size, top) => { /* a loop over `size` and `top`, reading `few` */ }
    return loop(0, xs)
}
```

That is a closure made and a call for each invocation of the owner, around a
loop that is the owner's. The first step of preparation, on normalized FAST,
writes the loop where the call stood:

```js
(few, xs) => {
    let size = 0
    let top = xs
    while (true) { /* the same body */ }
}
```

- The call's arguments are the loop's entry values, in their order.
- The loop's result is the call's value.
- A read of a capture is a read of what was captured, in the loop and in the
  captures of the functions it makes. No name is added.
- The helper's definition is gone.

Two profiles share the rule. They differ in where a call may stand.

## Wherever the call stands: Rust and function text

`_inlineLoops(function)` writes the loop of every helper the function defines
and calls once, wherever that call is among the function's own regions:

| The call | The loop |
|---|---|
| all of a `return` | a statement before it; the `return` names its result |
| all of a required definition | a statement before it; the definition names its result |
| an operand, an argument, a lazy definition, a `throw`, an exit of another loop | a block in its place that holds the loop and yields its result |

So a loop is a loop of its function in each of these, none of which was
before:

- a second loop after a first, which stands at the first one's exit;
- a loop in the body of another loop, or in a function that calls itself in
  tail position, which is a loop already;
- a loop in a branch, or in one arm of a conditional that joins after it;
- a loop of several breaks with code after it;
- a loop of more state values than a function has parameters, whose helper
  takes them as one array.

A helper that a written loop defines is written in turn, so loops nest to any
depth. Preparation gives a block that holds statements its place in the
statement flow, earlier operands first
([result blocks](../README.md#common-fast-preparation)).

A capture the loop may not read in place is established where the helper was
made, as making the helper established it, under the helper's own name for
it. A lazy definition is established at its first read, and the helper's
definition demanded it where it stood. A result of a block, a conditional or
a loop may be a variable its statement assigns. An expression is computed
once. A primitive, an input of the function and a required definition are
read in place.

## At the function's exit: FJS source

`_inlineLoop(function)` writes one helper: a required definition among the
body's own statements whose one call the function returns, every capture of
which the loop reads in place. Source preparation then writes the loop with a
`return` at each exit
([source loop preparation](../README.md#source-loop-preparation)), and the
text reads back as the graph it was written from: graph construction makes
the same helper of the loop, with the same arguments.

A call anywhere else keeps its helper in source output. That is the graph's
own spelling: the graph holds a function there, and FJS output does not
leave a loop with `break`
([terminal loops](../../../../compiler/todo/terminal-loops.md#a-function-used-once-is-inlined)).

## What keeps its helper in both

- **The helper is read anywhere else**: called twice, passed, or captured by
  a function. The helper must be a required definition.
- **The helper is more than a loop.** It must be the function graph
  construction makes of a loop: one statement loop over its own parameters
  in their order, whose one result it returns
  ([canonical invocation roots](../../../../edag/from_fast/loop/root/README.md)),
  with no rest parameter, self binding, group or prefix.
- **The call spreads an argument** or passes another count than the helper
  takes.
- **The function would become a loop over its own parameters.**
  `(a, b) => loop(a, b)` with nothing read from `a` or `b` in the body would
  be written as a loop entered with the function's parameters, which reads
  back as the loop's function and not as the caller of one. A function that
  is such a loop already takes the loops of its helpers.

## With constants precomputed

`fjs compile` writes from a module's value, in which the closed nodes of a
function are constants of the module
([precomputation](../../../../edag/todo/precompute-closed-nodes.md)). Two
things follow, both proved in
[`loop-output.proof.f.js`](../../../../compiler/loop-output.proof.f.js).

- A helper that reads nothing of its function is such a constant. The
  function captures it and returns its call, there is no definition in its
  body to take the loop from, and the call stays:
  `const loop = (x, y) => …; export default (a, b) => loop(b, a)`.
  [Direct calls](../../../../edag/todo/direct-calls.md) is the same question
  for any known callee.
- The constants of a function are declared in the order its graph reaches
  them, a helper before its arguments. The loop's text reads its entry
  values first. Where an entry value and a value the body reads are both
  constants, the first output declares them in the graph's order and the
  output of that in the text's; the second is its own output. Nothing but
  the order of two `const` declarations differs.
