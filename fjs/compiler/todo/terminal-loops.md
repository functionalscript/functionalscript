## Make every FAST loop terminal

**Priority:** P2
**Status:** wip

### Problem

A source loop with more than one state variable reaches the graph as a
recursive helper that takes one state array and returns one result array
([helper construction](../../edag/from_fast/README.md#helper-construction)).
The writers recover the self call as a `while`, but the arrays are real graph
nodes, so the output allocates them:

- one entry array per call of the loop;
- one next-state array per `continue`, read back by constant index at the
  start of the next iteration;
- one result array per exit, which the caller projects.

The number of state variables, known when the AST becomes FAST, survives only
as the length of those array literals. A recursive function of the same
meaning keeps it as its arity and gets locals. At `66d3fcf8`:

```js
const gcd = (a, b) => b === 0 ? a : gcd(b, a % b)
```

is `["=>", 2, [], …]` with a two-argument self call, and its Rust holds two
`let mut` locals. The same function written as a loop,

```js
const gcd = (a, b) => {
    while (b !== 0) {
        const t = a % b
        a = b
        b = t
    }
    return a
}
```

is an outer function that calls an inner `["=>", 1, [], …]` with `[a, b]`,
whose self call builds `[b, a % b]` and whose exit builds `[a, b]`; the Rust
keeps one local holding the array, reads both slots in the condition and again
in the body, and allocates a new array every round.

Two neighbouring shapes show the same cost:

- A loop already written in terminal form, `while (true) { if (f(a)) { a = a
  + 1 } else { return g(a) } }`, takes the array helper even with one state
  variable, where `while (f(a)) { a = a + 1 }` followed by `return g(a)` takes
  the scalar helper. The terminal spelling is the worse one today.
- A loop over the function's own parameters reuses the function
  ([canonical invocation roots](../../edag/from_fast/loop/root/README.md)) and
  calls itself with two arguments, but still packs the next values as
  `[b, a % b]` and passes that array's slots.

This is measurable. `next` in
[`types/list`](../../types/list/module.f.js) is a `while (true)` over two
`let` variables. Compiling `crypto/sha2` to Rust with the compiler built as a
native executable from pull request 4460's head `0b815406`, `next` and the
wrapper that packs its argument and unpacks its result took about an eighth of
the run, and the same function was about seventy times slower than under Node,
where most hot functions were ten to twenty times slower. How much of that is
the arrays, as against member reads, the `in` call and clones in the same
body, was not measured.

### Proposal

Redefine the FAST loop: **a loop is the last operation of its function, and
its only exits are returns.** It has `continue` and `return`; it has no
`break` and no normal results. The code that followed the loop moves into the
exit:

```js
let a = 0
while (f(a)) { a = a + 1 }
return g(a)
```

becomes, in FAST,

```js
let a = 0
while (true) {
    if (f(a)) {
        a = a + 1
    } else {
        return g(a)
    }
}
```

Three changes follow, and the first two are needed together: the terminal
form alone still takes the array helper, as the problem shows.

1. **Exits return the function's value.** Nothing is handed back to a caller
   to finish, so no result array is built and the caller projects nothing.
2. **State travels as arguments.** The helper is
   `(s1, …, sN) => condition ? self(next1, …, nextN) : rest`, so the count is
   the function's arity in the graph and no pass has to restore it. Next
   values that depend on each other are bound before the call, not packed
   into an array.
3. **A writer may inline the helper.** The loop arrives as a function literal
   called at once, in tail position, whose body tail-calls itself. Printing
   that as a loop with N locals in the calling function is a syntactic rule
   over the graph, not a guess about array contents. It is separate work, and
   the place for it is common preparation, shared by the JavaScript and Rust
   writers. [Direct calls](../../edag/todo/direct-calls.md) asks for the same
   knowledge about a known callee.

EDAG's schema does not change; its graphs for loops do.

#### Where the rest cannot move into the exits

"Always last" is made true by construction. Where the following code cannot
be moved into the loop's exits, the loop is extracted into a generated
function of its own and is the last operation of that function. This is the
helper that exists today, and it is the only place a result package survives,
and only for more than one result.

That function is the graph's spelling of the loop and nothing more: EDAG has
no loop of its own. FJS source output spells it as it is, and Rust output
inlines it, as it inlines any function with one use
([a function used once is inlined](#a-function-used-once-is-inlined)).

- **Nested loops.** The continuation of an inner loop is the remainder of the
  outer iteration and the outer `continue`. As functions that is the inner
  helper tail-calling the outer one, which
  [loop construction](../../edag/from_fast/loops.md#enclosing-function-returns)
  forbids: only self tail calls become loops, and a cycle between two helpers
  grows the stack. The inner loop is extracted and returns to its caller.
- **Several exits, or a loop in one arm of a conditional with code after
  it.** The following code would be copied into every exit, and the copies
  compound; loop construction records that an earlier root constructor grew
  exponentially this way. Either the suffix is one shared node that every
  pass treats as shared, or the loop is extracted.
- **More state than a function has parameters.** Root reuse follows the
  shared function-length limit of sixteen, and the source-loop proofs carry
  eighteen state values. A generated helper needs a higher limit or the array
  form as its fallback.

#### Output

`while (true) { if (c) { … } else { return g(a) } }` is valid JavaScript and
Rust as it stands. Choosing one return as the path that breaks, and printing
the code after it flat as the source had it, is optional: it matters for FJS
source output, and is unambiguous only when the loop has one exit.

#### What it simplifies

FAST loses loop results and `break`. In construction, the tagged
normal/return/break/continue packets and the normal-result joins lose most of
their work. The simplification is partial: extraction is new, and a return
out of a nested, extracted loop still needs transport to its owning function.

### The source writer is the array helper's mirror

Passing several state values as arguments changes more than the graph.
[Common preparation](../../js/ast/prepare/README.md) in source mode spells a
loop of several inputs over one packed variable, `let s = [a, b]`, with the
next state assigned as one array. Read back, that text is a loop of one state
value holding an array, which is the array helper's graph exactly: the packed
spelling and the array helper are each other's fixed point.

With the state as arguments and that spelling unchanged, a two-variable
`while` written as FJS source no longer compiles to the graph it was written
from: the first output reads back as a different graph and only the second
generation settles. The `for…of` proofs that put a loop under a `while`
(`underWhile`, `places`, `continuesNested`) assert the first-generation fixed
point and fail. Writing each input as a `let` of its own is not enough by
itself: preparation's general path adds a result slot that the loop writes
before its `break`, the reader takes that slot for another state variable,
and each generation grows one.

So the source spelling changes together with the graph, and the spelling that
needs no result slot is the terminal one this proposal already asks for:
`while (true)` over one `let` per input, every exit a `return`. The language
designer chose it, for the first step that passes state as arguments, on the
condition that the FJS parser reads it back.

It is written for every source function that returns its last loop's one
result at once, whatever the count of inputs, since the rule is about the
function and not the count: a helper is such a function, and so is a function
whose loop iterates its own parameters. The text reads back as a loop over
aliases of the function's parameters, which root reuse turns into the same
self-calling function. A `for…of` keeps its spelling. A helper of several
results still returns them as one array at its exits.

One read differs between generations. A read the loop's test shares with its
step, `const n = xs[0]`, is one `const` in the terminal text and one node in
its parse, where the earlier spelling wrote it twice. The single-state scalar
shape repeats a read that merges ([`edag/loop`](../../edag/loop/README.md)),
so a rest-only root with such a read gives the same text and the same merged
graph from its first parse, and the same graph under an analysis that keeps
every node its own only from its second.

### Tasks

- [x] Pass at most one state value as the helper's argument, and return one
  result as it is. Loops of zero or one state value whose body is not the
  scalar shape leave the array helper; their source spelling is the scalar
  one and is its own fixed point.
- [x] Spell a loop, in source mode, as one `let` per input with `return` at
  each exit where its function returns the loop's result at once, so that the
  text reads back as the graph it was written from.
- [x] Pass several state values as arguments, up to the function-length
  limit. The array helper stays for wider state.
- [ ] Remove the packed and plain source layouts of
  [common preparation](../../js/ast/prepare/README.md), the observed-rest
  branch plan among them, where no compiler output reaches them any more, and
  their descriptions in the preparation, serializer and source-loop documents.
  Their proofs build the loops directly.
- [ ] Pass the next values of a reused function root without the array that
  packs them.
- [x] Move the code after a loop into its exit where the loop has one break
  and is at the top level of its function, so that no result array is built
  ([code after a top-level loop](../../edag/from_fast/README.md#code-after-a-top-level-loop)).
  `kept` in [`edag/host/memo`](../../edag/host/memo/module.f.js) was the
  measured case. Its loop returns from inside and has code after it, so its
  helper answered `["return", value]` or `["normal", [state]]` and the caller
  tested the tag; the two functions took 7% of a native compile of
  `compiler/tokenizer`. Now the helper returns the function's value from
  both.
- [x] Inline an immediately called helper in common preparation
  ([a function used once in its caller](../../js/ast/prepare/inline/README.md)).
  A function whose loop is its exit reached preparation as a helper it
  defined and called once, in tail position: a closure made and a call for
  each invocation of the function, around a loop that is the function's own.
  Now the loop is a statement of that function, for the three writers. A
  helper called anywhere else kept its call, which
  [a function used once is inlined](#a-function-used-once-is-inlined) takes
  up.
- [x] Inline every function used once
  ([a function used once is inlined](#a-function-used-once-is-inlined)).
  This replaces "extraction" as a task: the graph keeps a function for a
  loop that is not its function's last operation, FJS output spells it, and
  Rust output inlines it. The shapes that still keep a function are tasks
  of that section.

### A function used once is inlined

**Decision (language designer):** a loop is a function in the graph and stays
one. Nothing is fixed for loops as such. The fix is generic: **a function
that is used only once must be inlined.**

The graph has no loop, so a loop that is not its function's last operation
is a function there, called once. FJS source output is the graph's own
spelling and keeps that function: a `while (true)` that leaves with `return`,
which reads back as the graph it was written from.

A loop does not leave with `break` in FJS output. That spelling was decided,
tried and withdrawn. The reader makes a result of every `let` a loop assigns
and packs several into one array, so the writer has to invent what the graph
does not hold and the reader has to take exactly that apart again. It did
not for a loop of two state values whose break computes a value:
`(n, o) => { let r = 0; let x = 0; while (true) { if (r >= n) { x = o.q; break } r = r + 1 } return [r] }`
written with `break` and read again grew one array around its result at each
generation, `[0]`, then `[0][0]`, and settled at none.

What the decision removes is the function at run time, in Rust output: no
closure is made and nothing is called for a function with one use. Used once
means one read of the function, which is the callee of a call and is not in
the function itself. Its identity, its `length` and its text are then
unobservable, so the call is its body. The graph does not change, and
neither does a hash.

Counted over 88 probe shapes, with the functions of the Rust output against
the functions of the source, 23 shapes held a loop's function when the work
below began, 2 did after its first task and none does after its second.
Over 32 shapes of a function used once that is no loop, the Rust output
held 68 functions for the 74 of the sources and holds 41. The compiler's own
generated program, `nanvm/fjsrs/src/gen.program.rs`, went from 168
functions to 92 and from 255 calls of a value to 179.

| A function used once | Rust |
|---|---|
| a second loop after a first; a loop in a tail branch | inlined |
| a loop of one break, not at its function's top level, with code after it | inlined |
| a loop of several breaks with code after them | inlined |
| a loop in the body of a loop, of a `for…of`, or of a function that calls itself in tail position | inlined |
| a loop in one arm of a conditional that joins after it | inlined |
| a loop that reads the result of a `for…of` before it | inlined |
| a loop of more state values than a function has parameters | inlined |
| a `throw` in one arm of a conditional in a loop body | inlined |
| a function that reads nothing of its function, where constants are precomputed | inlined |
| a loop no path of which continues | inlined |
| a function called once at the top level of a module | inlined |
| a function that is not a loop | inlined |
| a function with a rest or a default parameter, or called with more arguments than it has parameters or with a spread | open |
| a function that is one arm of a conditional, or a member of an object | open |
| a function captured by a function that hands it on to a third | open |
| the functions of a `for…of` with `break` or `return` in its body | not measured |

- [x] Inline a function used once that is a loop, wherever its one call
  stands, in Rust and in function text
  ([where the body stands](../../js/ast/prepare/inline/README.md#where-the-body-stands)).
  One rule over normalized FAST. The result has no array of results taken
  apart where the loop is all of a definition or of a return; a loop of
  several results still builds the array at its exit, once.
- [x] Inline every function used once, a loop or not
  ([a function used once in its caller](../../js/ast/prepare/inline/README.md)).
  What was new is the body of a function that is no loop, whose `return`
  is the value where the call stood, and its parameters, each read as its
  argument or established before the body. A loop no path of which
  continues, which is a function of no state, is one of these.
- [x] A function used once that reads nothing of its function. With
  constants precomputed it is a constant of the module and the function
  that calls it captures it. A function read once, by a capture of a
  function that calls it once, stands in that function
  ([in the function that captures it](../../js/ast/prepare/inline/README.md#in-the-function-that-captures-it)).
- [x] A function called once at the top level of a module. The module's
  block is prepared as a function's body is.
- [x] A function's text does not change with what was inlined into it from
  outside. Function text is of a function's own code
  ([function text](../../edag/function-text.md#a-function-used-once)), so a
  function that took in the body of one it captured carries the function
  it was, and answers with that one's text.
- [ ] A function with a rest parameter, which a default parameter is
  lowered to, and a call with more arguments than parameters or with a
  spread. The body needs the argument array the call would have built.
- [ ] A callee that is no definition of a function: one arm of a
  conditional, or a member of an object.
- [ ] A function captured by a function that does not call it but hands it
  to a function made inside it, two captures deep.
- [x] A chain of constants, each used once by the next. A constant that
  needs another is a block of the two, which is its value once the first
  stands in the second, and the definition of a function from then on
  ([in the function that captures it](../../js/ast/prepare/inline/README.md#in-the-function-that-captures-it)).
- [x] The cost of the step. It reads a body once a round for how each of its
  functions is used and makes every change of the round in one walk of the
  body's own regions
  ([a round at a time](../../js/ast/prepare/inline/README.md#innermost-first-a-round-at-a-time)).
  Written first as one function at a time, with the body read anew after
  each, it was quadratic and worse in the functions of one body. Compiled to
  Rust on one machine:

  | A generated module | without the step | one function at a time | a round at a time |
  |---|---|---|---|
  | 800 functions, each called once by one of 800 exported ones | 6.6 s | 16.0 s | 6.6 s |
  | one function of 800 local functions, each called once | 6.6 s | 16.7 s | 5.8 s |
  | the same two at 400 | 3.5 s, 3.2 s | 5.0 s, 5.5 s | 3.1 s, 2.8 s |
- [ ] `break` and `return` in a written `for…of`
  ([`for…of` exits](../../js/ast/prepare/todo/for-of-exits.md)): four
  functions and a tagged array per round today. Count which of them have one
  use.
- [ ] Function text. It leaves a loop with a labelled `break`, and it
  spells an inlined body that is an operand as a function called at once.
  Its preparation is the one code has, so a function defined and called
  once in a body is inlined in that body's text too. Proposed, not decided:
  function text is the FJS spelling of its function, with nothing inlined,
  so that no JavaScript-shaped output leaves a loop with `break`. The text
  is never run, but it is an output.
- [ ] A `throw` in one arm of a conditional in a loop body is written in FJS
  source output as a function called at once, which the graph does not hold.

### Open questions

- How many loops in the tree are the simple case — top level in their
  function, one exit, within the parameter limit? Not counted over the tree
  yet. Moving the code after such a loop into its exit and writing it as its
  function's own took 86 of 5866 closure sites out of the compiler written
  as Rust, and compile times of six modules by the native compiler moved by
  between 3% faster and 1% slower, which is its noise. The loops that count
  are the others.
- One helper called from two places: two loops of one text and one set of
  captures are one function in the graph, and it is called twice where their
  entry values differ. Answered by the generic rule: nothing has to tell a
  loop's function from a `gcd` the source wrote. A function with one use is
  inlined and a function with two stays a function, whichever it was.
- Does the interpreter's `invoker` loop, which handles tail calls
  ([non-tail recursion](../../edag/host/call/todo/non-tail-recursion.md)),
  cover a helper called once in tail position by its owner at any depth?
- Should single-exit loops print flat in FJS source output, and what does
  that do to the first-parse fixed points the
  [source-loop contract](../../edag/to_fast/source/loops/README.md) keeps?
  Answered: no. FJS output does not leave a loop with `break`
  ([a function used once is inlined](#a-function-used-once-is-inlined)).
- Is the code after a loop still to be moved into its exit wherever that
  code ends its function, beyond the top level? It would make fewer
  functions in the graph: a loop in a branch that returns, written with a
  `return` at each exit, reads back as a graph with one function less than
  its source has. With a function of one use inlined, Rust output no longer
  needs it.
- Every loop's graph, function text and hash changes. Which proofs pin those
  spellings, and are any of them contracts as opposed to witnesses?
- A function that returns from inside an `if` and goes on is written as a
  `while (true)` over its parameters that never continues:
  `(n, c) => { let k = 0; if (c) { if (n > 5) { return "early" } k = n * 2 } else { k = n + 1 } let r = 0; while (r < k) { r = r + 1 } return [r, k] }`.
  Read back, that loop keeps no state, and the parameters are its captures in
  the order the text first names them: the order of the `let`s. The loop
  written from that graph has no `let` and names them in the order its body
  reads them. So the graph of the second output differs from the first's in
  the order of two captures, where the two were one graph while the state was
  one array. The second output is its own output either way, and every
  generation computes the same values. Should the writer spell such a
  function without a loop?

### Related

- [Structured loop construction](../../edag/from_fast/loops.md) and
  [`from_fast`](../../edag/from_fast/README.md): the helper, completion and
  join contracts this replaces in part.
- [Canonical invocation roots](../../edag/from_fast/loop/root/README.md): the
  existing case where a loop already is its function.
- [`edag/loop`](../../edag/loop/README.md): the scalar shape, which is the
  one-variable instance of the proposed helper.
- [Self-tail output conformance](../self-tail-output.md) and
  [compiler architecture](../architecture.md#loop-integration): the output
  requirement and the stage owners.
- [Direct calls](../../edag/todo/direct-calls.md): calling a known callee
  without the generic call path, which this gives a measurement for.
- [`switch` lowering](../../js/ast/sugar/todo/switch-loop-tail.md): a
  `switch` lowers to a loop and takes whatever a loop becomes.
