# Integer ranges and flow refinement

Why does the [checker](./checker.md) give the expression below the type
`int(0, 200)` when its input is a byte? Why does a later read of the same
input still have type `u(8)`?

```js
const s = get('s')
if_(lt(s, n(10n)), s, n(200n))
```

Find this example near the end of the [refinement proofs](../check/refinement/proof.f.js).
There are two calculations here. The comparison restricts the input in
each arm. The join describes the value that comes out of the expression.

## The interval lattice

The [range operations](../check/refinement/module.f.js) order types by
containment. A smaller set of possible integers gives more information.
For example, every value in [2, 5] fits [0, 9], so the former is a
subtype of the latter. Bounds are inclusive.

- `meet` keeps values satisfying both constraints. For [2, 5] and
  [4, 8] it takes the larger lower bound and smaller upper bound, [4, 5].
- `range` returns `null` for inverted bounds. This is the empty set in
  the range calculation. It differs from [0, 0], which contains zero.
- `join` takes the smallest interval containing either input. Joining
  [0, 9] with [200, 200] yields [0, 200]. The gap disappears because
  one interval cannot describe two separated sets.

This lattice is the integer part of the type system. A product's field
structure and a sealed type's permitted variants carry different facts.

## Apply a comparison in both directions

Look up `compared` in the range operations. It takes the operator, the
outcome and both input intervals. For a true `a < b`, the greatest
possible `a` is at most the upper bound of `b` minus one. The least
possible `b` is at least the lower bound of `a` plus one. Each bound
is clipped to its original interval.

For example, let both operands range from 0 through 9. A true outcome
gives [0, 8] and [1, 9]. The pair (8, 1) still fits those two intervals
even though it violates the comparison. The calculation retains separate
bounds for each operand and loses the relationship between them.

A false `lt` means greater than or equal, so equality remains possible.
For `le`, the strict case occurs on the false side instead. True `eq`
takes the intersection for both operands. False `eq` can remove a known
singleton at an endpoint. Excluding 0 from a byte leaves [1, 255].
Excluding 10 leaves the interval unchanged because it would need a hole.

## Install the facts only where they hold

At the call to `compared` in the [term checker](../check/module.f.js),
the arm must select a single outcome. Both operand types must be integer
ranges. Only a direct local read receives a nonempty replacement range.
A literal can bound the other operand without acquiring a binding.
An empty result supplies no replacement for that operand.

In the opening example, the true arm reads `s` as [0, 9]. The false
arm knows [10, 255] but returns the literal 200. Joining the two results
explains [0, 200]. Bind that whole expression to `r` and read `s`
afterward. The outer environment still says [0, 255]. An arm covering
both boolean outcomes likewise gets no new fact from the test.

## A range is not provenance

Closed brands are opaque to the comparison refinement lattice. A test
can establish that an integer fits in 16 bits, but cannot establish
that it came from a trusted code-unit extractor. Opening a brand to its
integer range permits ordinary arithmetic without granting a way back
into the brand. See the brand introduction and comparison cases in the
[checker](../check/module.f.js).

## A repeat starts a new iteration

The loop proof declares a byte parameter `k`, initially zero. If
`k < 10`, it repeats with 100. Otherwise it returns `k`.

The back edge checks 100 against the declared byte type. The narrower
[0, 9] describes the current read, so using it to constrain the next
value would wrongly refuse this loop. Repeating with 256 does fail the
declaration check. Only the false arm exits normally, yielding [10, 255].
The concrete run returns 100. The checker can establish the wider bound
without simulating the loop.

For the effect on generated instructions, see the discussion of narrowed
local reads in the [emitter](../wasm/module.f.js).
