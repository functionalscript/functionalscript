## How a loop's state travels, decided in one place

**Priority:** P3
**Status:** open

### Problem

A loop becomes a helper function in one of three shapes, and the shape is
a convention between the helper and its caller: how the state goes in,
how the results come back, and how many bindings the helper makes for
itself. The convention is split across two modules.

[`loop`](../module.f.js) builds the helper: `scalarHelper`,
`argumentHelper` and `aggregateHelper`. The loop lowering in
[`from_fast`](../../module.f.js) decides which one, and then restates
each helper's shape to stay in step with it:

```js
// the loop lowering in from_fast
const direct = !scalar && state.loop.parameters.length <= maxLength
const single = scalar || direct && state.loop.results.length === 1
return bind(scalar ? done(0) : fresh(direct ? 1 : aggregateWidth), next => {
    const helper = scalar ? scalarHelper(state.loop) : direct ? argumentHelper(state.loop, next) : aggregateHelper(state.loop, next)
    ...
    lowerValues(valueTask, scalar || direct ? state.loop.initial : [['array', state.loop.initial]], local)
    ...
    single ? value.exp : ['.', value.exp, i]
```

Four lines there each know something a helper already decided: the
bindings it needs, that the aggregate takes its state as one array, and
that one result is returned as it is. `aggregateWidth` is exported only
so that the caller can repeat the count.

The helpers repeat each other as well. All three build the same frame:
the target, no rest and no self, `freeLoopBindings` as captures, one
`loop` statement and a `return` of the result's binding. And
`scalarHelper` is `argumentHelper` of a loop of one result: a scalar loop
has one (`scalarLoopOf`), and for one result `argumentHelper` keeps the
loop's results and body and never reads its `result` binding.

### Proposal

`loop` exports the decision with what follows from it, and `from_fast`
reads it:

```js
/** How a loop's helper is called: the bindings it makes, the helper, its arguments, and a result of its answer. */
export type HelperPlan = {
    readonly width: number
    readonly helper: (next: number) => FastFunction
    readonly arguments: readonly Value[]
    readonly result: (answer: Exp, i: number) => Exp
}
/** @type {(loop: Loop) => HelperPlan} */
export const helperPlan = ...
```

The lowering keeps `fresh(plan.width)`, `plan.helper(next)`,
`plan.arguments` and `plan.result`, and no `scalar`, `direct` or
`single`. Inside `loop`, the three helpers share one frame, a function of
the loop statement and the result's binding, and `scalarHelper` goes.

### Open questions

- `scalar` also chooses between `done(0)` and `fresh(1)`: a scalar
  helper takes no binding from the supply. With `scalarHelper` gone, a
  width of 0 for a loop of one result keeps the numbering of every
  program as it is; a width of 1 would renumber. The first is proposed.
- Whether the proofs that call `aggregateHelper` and `argumentHelper`
  with their default binding keep those exports, or read a plan.

### Tasks

- [ ] One frame for the three helpers; `scalarHelper` is
      `argumentHelper`.
- [ ] `helperPlan`, with its proof; the loop lowering reads it, and
      `aggregateWidth` is no longer exported.

### Related

- [loops.md](../../loops.md#helper-construction) — the helper contract
  this keeps.
