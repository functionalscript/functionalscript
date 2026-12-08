# Control flow and ownership

When reading a [term](./representation.md), ask what can reach the next
expression and who owns each value when it gets there. A branch can
change both answers.

## Which results reach the join?

The [checker proof](../check/proof.f.js) declares a function returning
`u(8)` with the body `if_(get('b'), n(2n), n(1n))`. The constructor
matches a boolean. The true arm yields exactly 2 and the false arm
exactly 1. At the join the inferred result is `int(1n, 2n)`. Checking
that it fits the declared byte preserves this more precise body type.

The [interval rules](../check/refinement/module.f.js) take the smallest
interval covering both results. If the arms produced 1 and 3, that interval
would also contain 2. A range describes a bound, so membership alone
does not prove a value is reachable. Within an arm a comparison can give
a tighter bound. For example, a byte known to be less than 10 can lie
only in 0 through 9 there.

A branch to `return` sends its payload directly to the function result.
Its local type is the empty sum. In the proof where one arm yields a
canonical float and the other returns early, only the first contributes
to the local join. The result there remains `f64c`.

## Who consumes a call argument?

A borrow permits the callee to read a value while the caller retains
responsibility for it. An owning parameter transfers that responsibility.
Follow the parameter mode even if two calls have the same result type.

The [owned checker proof](../check/owned/proof.f.js) seals a cell, binds
it to `x`, then passes it to `self.eat` twice. The first call takes
ownership. Checking the second produces `f: x is used after it was consumed`.
A binding still in lexical scope can already have given up its value.

In plain IR the [lifetime pass](../lifetime/module.f.js) can arrange a
duplicate when a counted value must survive a transfer. A final transfer
can use the existing owner. If the last use only borrows, the owner still
needs a release. A type whose remaining variants are all copyable needs
neither operation. See the [lifetime proofs](../lifetime/proof.f.js)
for the rewritten bodies.

## Follow one trip around a loop

Compare [trimStart](../from_fast/strings.f.js) with its owned form in
the [host proof](../from_fast/proof.mjs). For input `" a"` the loop
executes its test twice.

1. The function borrows `s`. The string arm duplicates it for the loop.
   The other arm traps. Only the string reaches the initial loop binding.
2. The loop parameter `#1` owns `" a"`. The length check guards the
   first-unit read. Unit 32 is a space, so the body obtains `"a"` from
   `String.substring` while the old string is still available.
3. `Any.drop(#1)` releases the old owner. The branch
   `br L0 { #1: $0 }` supplies the replacement as the next iteration's
   parameter. A branch to a block would exit that block with its payload.
4. The next first unit is 97. The loop finishes with `#1` itself.
   Returning it transfers ownership to the caller. Dropping it on this
   path would release the very result being returned.

The two paths balance differently. On the back edge the old owner is
released and a new one enters. On exit the current owner leaves as the
result. Counting drops in the text alone cannot establish either fact.
