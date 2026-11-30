## `continue`, `break` and `return` in a written `for…of`

**Priority:** P3
**Status:** blocked — follows [the `for…of` statement](./for-of-statement.md)

### Problem

The `for…of` loop the source writer recovers has a plain body: a round ends
at its end and nowhere else. A body with `continue`, `break` or `return`
keeps the helper spelling.

```js
export default xs => { let t = 0; for (const x of xs) { if (x < 0) { continue } t = t + x } return t }
```

In the graph such a round is a decision whose arms each end the round on
their own: two tail calls of the helper for `continue`, a tail call and an
answer for `break`, and for `return` an answer tagged `"return"` or
`"normal"` that the caller unpacks.
[`forOfLoopOf`](../../loop/for_of/module.f.js) refuses all three, since
its round has one end.

### Decided: `continue` is written in every arm

**Decision (language designer):** several `continue` arms are written in
the exact form, each arm ending its round with an explicit `continue;`:

```js
for(const $2 of $0){if($2<0){continue;}$1=$1+$2;continue;}
```

That text reads back to the graph it was written from, two tail calls, one
for each arm, and is a fixed point at once.

The normalized form, where the arms fall through to the end of the body
(`if(c){}else{…}`), reads back as a different graph and is **not** to be
used.

Dropping a trailing `continue;` is a possible later refinement, only where
the reader would still produce the same graph.

### Open

- `break`: each arm either continues or leaves with the variables as they
  are; the written `break;` has to read back to the same two exits.
- `return`: the helper's tagged answer and the caller's unpacking have to
  be recognized together, and the written `return` belongs to the
  enclosing function.
- Whoever implements a form shows that it settles: the text written from
  the graph the text reads back to is the same text.

### Related

- [the `for…of` statement](./for-of-statement.md)
- [source loops](../../../../edag/to_fast/source/loops/README.md)
