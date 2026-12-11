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
  ([a loop helper as its caller's loop](../../js/ast/prepare/inline/README.md)).
  A function whose loop is its exit reached preparation as a helper it
  defined and called once, in tail position: a closure made and a call for
  each invocation of the function, around a loop that is the function's own.
  Now the loop is a statement of that function, for the three writers. A
  helper called anywhere else keeps its call: in a branch, as an operand, or
  at an exit of another loop, as the second of two loops in a row is. So
  does a helper that reads nothing of its function where constants are
  precomputed, since it is a constant of the module by then
  ([direct calls](../../edag/todo/direct-calls.md)).
- [ ] Extraction for nested loops and shared suffixes, and what is then left
  of the completion packets and normal-result joins. Two shapes at the top
  level of a function wait for it too: a loop followed by the function's own
  tail call, which is a loop inside the invocation loop, and a loop of
  several breaks, whose following code is a shared suffix. These are the
  loops whose helpers preparation still calls, since none of them is its
  function's exit.

### Open questions

- How many loops in the tree are the simple case — top level in their
  function, one exit, within the parameter limit? That count decides whether
  the simple rule covers the hot paths or extraction dominates.
- Does the interpreter's `invoker` loop, which handles tail calls
  ([non-tail recursion](../../edag/host/call/todo/non-tail-recursion.md)),
  cover a helper called once in tail position by its owner at any depth?
- Should single-exit loops print flat in FJS source output, and what does
  that do to the first-parse fixed points the
  [source-loop contract](../../edag/to_fast/source/loops/README.md) keeps?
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
