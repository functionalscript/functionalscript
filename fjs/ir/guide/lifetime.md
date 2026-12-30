# How the lifetime pass inserts copies and releases

The [lifetime pass](../lifetime/module.f.js) has to answer two questions
at each read. Does the surrounding expression take ownership? Will the
current owner still be needed afterward? The last read of a string might
transfer it to the caller, or merely inspect its length. Only the second
case leaves a release for the current scope.

## Start with the result and work back to the inputs

Find `dropped` in the [lifetime proofs](../lifetime/proof.f.js). Its
plain body binds a string made from one unit and returns its length.
The rewritten body reads as follows.

```text
let s = String.from_unit(c)
let $0 = String.length(s)
let $1 = Any.drop(s)
$0
```

The length call borrows the string. Releasing it before the call would
invalidate the argument. Releasing it as the final expression would
return the release operation's result. The temporary preserves the length
across cleanup. Follow `letStep` and `after` to see how the pass arranges
this order.

## Track availability and demand separately

At the entry point, `lifetime` calls [checkPlain](./checker.md) before
rewriting constants and functions. In a function, look for `named`
and then `go`. The first gives temporaries places to live. The second
rewrites a typed term in a context that either reads or takes its value.

- `owned` tracks the local owners still available at this point.
  A transfer removes a name from this collection.
- `live` describes what later computation still needs. In `sequence`,
  the pass visits operands in evaluation order. For each operand it
  combines the free names of the remaining operands with the demand
  after the entire sequence. A borrow can also keep its owner live.
- `getStep` leaves a read alone when the type needs no accounting or
  the context only borrows. For a transfer it moves an available owner
  with no later demand. Otherwise it asks `dupOf` for a copy.

In the adjacent `copied` proof, the program binds `t` to `s` and then
computes `String.concat(s, t)`. The binding takes ownership, but the
first argument still needs `s`. The pass writes `let t = Any.dup(s)`.
Concatenation borrows both. The inner scope releases `t`, the outer
scope releases `s`, and the new string passes through both scopes.

## Why name a temporary before analyzing uses?

Imagine a call whose first argument creates a string and whose second
argument can branch out of the call. If that branch runs, the callee
never receives the first value. The caller must still be able to release
it. Look at `lastLeaving`, `settle` and `namedCall`. They arrange bindings
for the relevant expressions, including earlier computations whose
evaluation order must survive the rewrite. A temporary lent to a
borrowing call likewise needs an owner to clean it up afterward.

## Reconcile paths

`matchStep` must account for an owner consumed on one completing arm
and left over on another. The latter arm needs cleanup before the paths
rejoin. A branch leaving a region has a different cleanup point.
`brStep` preserves the outgoing value and releases owners in the scopes
it leaves before transferring control. In a loop, outer owners are lent
to the region. The loop owns its parameters, as the
[trimStart walkthrough](./semantics.md) illustrates. A parameter that
only ever takes borrows which outlive the loop borrows instead, so a
walk down a tree copies no node: [`lentLoops`](../lifetime/lending/module.f.js)
chooses those before the pass, and the owned checker judges the choice.

A trap abandons the path. There is no continuation on which to append
a release. A nonreturning call can still require cleanup *before* the
call, subject to what its arguments borrow. See `failStep`.

## When a rewrite is impossible

A copyable variant needs no hook. A counted type supplies operations for
duplication and release. For a module-defined counted type, look in
`dupOf` and `dropOf` for the conversion between a sealed value and the
carrier bits its hooks use. A linear resource has neither operation.
If a program requires a second owner or leaves one unused, the pass
must refuse that rewrite.

The output is once again a module of terms. The independent
[owned checker](../check/owned/module.f.js) verifies the resulting
transfers and borrow lifetimes. When debugging, compare the printed
rewrite with the [owned rejection cases](../check/owned/proof.f.js)
to distinguish an unavailable copy from a use after a move.
