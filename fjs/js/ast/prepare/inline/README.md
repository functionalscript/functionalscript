# A loop helper as its caller's loop

`_inlineLoop(function)` is the first step of
[common preparation](../README.md), on normalized FAST, for the JavaScript,
Rust and FJS source writers alike.

Graph construction makes a function of every loop that is not its function's
own ([helper construction](../../../../edag/from_fast/README.md#helper-construction)).
A function whose last operation is a loop therefore reaches preparation as a
helper it defines and calls:

```js
(few, xs) => {
    const loop = (size, top) => { /* a loop over `size` and `top`, reading `few` */ }
    return loop(0, xs)
}
```

That is a closure made and a call for each invocation of the function, around
a loop that is the function's own. Where the helper is called once and the
function returns that call, the loop becomes a statement of the function:

```js
(few, xs) => {
    let size = 0
    let top = xs
    while (true) { /* the same body */ }
}
```

- The call's arguments are the loop's entry values, in their order.
- A read of a capture is a read of what was captured, in the loop and in the
  captures of the functions it makes. No name is added.
- The function returns the loop's result, and the helper's definition is
  gone. Source preparation then writes the loop with a `return` at each exit
  ([source loop preparation](../README.md#source-loop-preparation)).

The text reads back as the graph it was written from: graph construction
makes the same helper of the loop, with the same arguments.

## What keeps its helper

A function of any other shape is answered as it is.

- **The call is not the function's exit**, or the helper is read anywhere
  else: a helper called in a branch, as an operand, as `[r, loop(0)]`, or at
  an exit of another loop. The helper must be a required definition among
  the body's own statements.
- **The helper is more than a loop.** It must be the function graph
  construction makes of a loop: one statement loop over its own parameters
  in their order, whose one result it returns
  ([canonical invocation roots](../../../../edag/from_fast/loop/root/README.md)),
  with no rest parameter, self binding, group or prefix.
- **The call spreads an argument** or passes another count than the helper
  takes.
- **A capture the loop may not read in place.** A capture is read in place
  where it is a primitive, an input of the function or a required definition
  of its body. A lazy definition is established at its first read, and the
  helper's definition demands it where it stands. A result of a block, a
  conditional or a loop may be spelled as that statement's own variable: a
  `for…of` result is the `let` its loop assigns, and a `let` read in a loop
  is that loop's state to the reader.
- **The function would loop over its own parameters.** `(a, b) => loop(a, b)`
  with nothing read from `a` or `b` in the body would be written as a loop
  entered with the function's parameters, which reads back as the loop's
  function and not as the caller of one.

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
