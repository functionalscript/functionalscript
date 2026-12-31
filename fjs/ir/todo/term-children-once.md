## A term's children, stated once

**Priority:** P3
**Status:** open

### Problem

[`module.f.js`](../module.f.js) states once what each kind of term holds,
for a `Term` and for a typed term: `terms` and `inside` read the parts,
`withTerms` writes a term over others, `mapTerms` and `mapTyped` map the
parts and answer the very term where none changed, and `binders` names
the locals that a node binds. The passes that treat every kind alike but
a few read that table. Five places still spell it:

- `someTerm`, beside it, reads the children where they are, so that a walk
  makes no list of them, and a kind that it misses is silently `false`;
- `misplaced` of [`check`](../check/module.f.js) finds a call that is not
  the last term, and only a `let` and a `match` have a last term of their
  own;
- `write` and `expand` of [`inline`](../inline/module.f.js) rebuild every
  node kind twice
  ([one walker for the inline pass](../inline/todo/one-walker.md));
- `named` of [`lifetime`](../lifetime/module.f.js) threads a counter
  through the children of `let`, `op`, `make`, `field`, `variant` and
  `block` and rebuilds the node unchanged;
- `emit` of [`wasm`](../wasm/module.f.js) writes "every function's body,
  then every constant's term" once per collector.

### Proposal

- `misplaced` walks `inside`, and `named`'s pass-through cases become its
  default, over the table;
- `someTerm` reads the table too, still with no list made;
- in `emit`, one `bodies` list that the collectors map over.

`free` in `lifetime` knows scopes and stays as it is, and so do the
passes with a rule for each kind: the checker, the emitters and `print`.
