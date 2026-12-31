# `NaN` as a key of an ordered map

What a contract on the maps of binding identities ran into, and why the code
stays as it is. Written so that the next person who puts contracts on these
maps, or reads their comparison, does not have to find it again.

**State, 2026-12-30.** No code was changed. A fix was written and proposed in
[#5152](https://github.com/functionalscript/functionalscript/pull/5152), and
withdrawn after its review: no program is known to reach the case.

## What happens

[`js/ast/by_id`](../../../fjs/js/ast/by_id/module.f.js) keeps a map in a B-tree
ordered by

```js
id < other ? -1 : id > other ? 1 : 0
```

`NaN` is neither below nor above any number, so this order answers `0`, "the
same key", for `NaN` against every key. In the map `{ 1, 2, 3 }`:

| Call | Answer |
| --- | --- |
| `idHas(map, NaN)` | `true` |
| `idSet(map, NaN, v)` | the entry of 2 is replaced |
| `idRemove(map, NaN)` | the entry of 2 is removed |

Nothing is refused, so the loss would show up far from its cause. Which entry
is hit depends on the shape of the tree: it is the first one the search meets.

## Why it is left alone

A key of these maps is a `BindingId`, a number that the compiler itself gives
out by counting. We looked for a way to a `NaN` identity in the parser and in
the passes that make new bindings, and found none. That was a reading of the
code, not a proof.

[AGENTS.md](../../../AGENTS.md#1-workflow) asks to use the actual input contract:
code does not handle an input that cannot occur. If one could, the place to
refuse it is where it enters, not the comparison.

## Where else

- [`js/ast/control`](../../../fjs/js/ast/control/module.f.js) has its own copy
  of the same order, used once a scope has more than 64 bindings. Its guard
  `typeof id === 'number'` lets `NaN` through. The copy could be replaced by
  the maps of `by_id`, whatever is decided about `NaN`.
- [`types/map`](../../../fjs/types/map/module.f.js) takes any key, so there
  `NaN` can occur, and it is handled: `numberOf` keeps `NaN` out of the tree of
  numbers, and it goes to the index of the other primitive keys.
- `cmp` of [`types/function/compare`](../../../fjs/types/function/compare/module.f.js)
  has the same shape. An ordered structure built on it with `number` keys needs
  the same thought.

## What it means for a contract

The B-tree is correct only for a total order. The type `BindingId` is `number`,
which admits `NaN`, so the statement "after `idSet(map, id, v)` every other key
keeps its value" is false for this type, and a prover or an enumeration of
inputs that includes `NaN` says so. There are two ways out:

1. **Say it in the contract:** `@requires` that the identity is not `NaN`. The
   code does not change, but every caller has to show it.
2. **Make the order total:** `NaN` after every other number, equal to itself.
   Callers owe nothing. This is what the local proof of `by_id` uses:

   ```js
   const cmpId = (id, [other]) =>
       id < other ? -1
       : id > other ? 1
       : id === other ? 0
       // one of them is `NaN` at least
       : other === other ? 1
       : id === id ? -1
       : 0
   ```

   `-0` and `0` stay one key. In Node a lookup became 0 to 6% slower; C and
   WASM were not measured.

## When to come back

- The contracts of `by_id` are to be merged: choose one of the two ways then.
- An identity starts to come from outside, for example a FAST tree that is read
  from a file: refuse `NaN` where the tree enters.
- A new ordered map with `number` keys is written: decide first whether `NaN`
  can be a key, and copy `types/map` if it can.
