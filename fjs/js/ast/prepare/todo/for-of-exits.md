## `continue`, `break` and `return` in a written `for…of`

**Priority:** P3
**Status:** open

### Problem

The `for…of` loop the source writer recovers ends a round at its end, or
at a `continue` that closes an arm of it. A body with `break` or `return`
keeps the helper spelling, and so does one whose `continue` closes no arm.

```js
export default xs => { let t = 0; for (const x of xs) { if (x < 0) { break } t = t + x } return t }
```

A current `tryFold` graph represents `continue` with `[false, nextState]`
and early exit with `[true, result]`. The general JavaScript output
iterates natively and calls the step. The open work is to emit the body
directly for the remaining exits.

In an older cursor-helper graph the arms each end the round on their own.
A `continue` calls the helper again, a `break` returns an answer, and a
`return` supplies a tagged completion for the caller to unpack.
[`forOfLoopOf`](../../loop/for_of/module.f.js) reads the first and refuses
the other two, since nothing but a `continue` ends its round.

### Done: `continue` is written in every arm

**Decision (language designer):** several `continue` arms are written in
the exact form, each arm ending its round with an explicit `continue;`:

```js
for(const $2 of $0){if($2<0){continue;}$1=$1+$2;continue;}
```

That text reads back to a fold with a continuing result in each arm and is
a fixed point at once.

The normalized form, where the arms fall through to the end of the body
(`if(c){}else{…}`), reads back as a different graph and is **not** to be
used.

A round is read as such where it is a decision of its ends: an `if`
without results closes it, and each arm ends by `continue` or is such a
decision in turn ([`ends`](../../loop/for_of/module.f.js)), handing on
references and primitives alone. An end writes the variables it changes,
then `continue;` ([`for…of` statements](../README.md#forof-statements)). An
arm may also end by a `throw`.

### Open

- `continue` that closes no arm. Where the round goes on after the
  decision that holds a `continue`, the decision has results and the
  `continue` stands before the rest of its arm:

  ```js
  for (const x of xs) { if (x < 0) { if (x < -5) { continue } t = t + 1 } else { u = u + x } }
  ```

  Written with a `continue` there and the join's values assigned after it,
  the text reads back as another graph, an assignment being a step of its
  own, and settles only at the second writing. It keeps the helper until
  the join is written as the source's own assignments in the arms.
- `continue` after a decision that only chooses values. The end is handed
  the chosen values where it stands, which no assignment named:

  ```js
  for (const x of xs) { if (x < 0) { if (x < -5) { t = 1 } else { u = 2 } continue } t = t + x }
  ```

  Written `const $4=…?[1,$2]:[$1,2];$1=$4[0];$2=$4[1];continue;`, each
  write is an assignment the source did not make: the text is a fixed
  point, but of another graph than the one it was written from. A round
  with one end is written that way today; a round with `continue` keeps
  the helper, which reads back as the same graph.
- Dropping a trailing `continue;`, only where the reader would still
  produce the same graph.
- `break`: each arm either continues or leaves with the variables as they
  are; the written `break;` has to read back to the same two exits.
- `return`: the helper's tagged answer and the caller's unpacking have to
  be recognized together, and the written `return` belongs to the
  enclosing function.
- Whoever implements a form shows that it settles: the text written from
  the graph the text reads back to is the same text.

### Related

- [`for…of` statements](../README.md#forof-statements)
- [source loops](../../../../edag/to_fast/source/loops/README.md)
