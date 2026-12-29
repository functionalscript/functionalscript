# Contracts on a whole module: the B-tree

Trial of 2026-12-28, on main `e373b9e0`. The module is `fjs/types/btree`:
lookup, insertion, removal and traversal of the persistent 2-3 tree that
`map`, `ordered_map`, `string_set` and the compiler itself stand on. The
format is in [format.md](./format.md), the specs and inputs in
[sources-btree.md](./sources-btree.md).

**Result.** Every one of its 24 functions, internal ones included, has a
contract: 61 specs. They hold on all 1,887 trees of up to three levels
with a key at every place, 819,379 calls. No bug was found in the B-tree.
Of 48 errors put in on purpose the contracts catch all 48 and the existing
proofs 47. This is checking by running, not a proof.

## What a contract looks like

A tree is held to the plain list of its values: each operation is said on
the list, and the tree has to answer the same and stay a B-tree.

```js
/**
 * @type {<T>(c: Compare<T>) => (tree: Tree<T>) => T | null}
 * @requires {c => tree => isTree(tree) && hasPlace(c)(contents(tree))}
 * @ensures {c => tree => r => r === match(c)(contents(tree))}
 */
export const findValue = c => tree => lookup(identity, null, c, tree)

/**
 * @requires {(c, _, key, tree) => isTree(tree) && hasPlace(v => c(key, v))(contents(tree))}
 * @ensures {(_, __, ___, tree) => r => height(r) !== 0 && (tree === null || height(r) - height(tree) <= 1)}
 * @ensures {(c, g, key, tree) => r => isSet(v => c(key, v), old => g(key, old))(contents(tree), contents(r))}
 */
export const insert = (c, g, key, tree) => { … }

/**
 * @requires {c => node => height(node) !== 0 && hasPlace(c)(contents(node))}
 * @ensures {c => node => r => isTree(r) && same(contents(r), without(c)(contents(node)))}
 * @ensures {_ => node => r => r === null || height(node) - height(r) <= 1}
 * @ensures {c => node => r => r === node || contents(node).some(v => c(v) === 0)}
 */
export const nodeRemove = c => node => { … }
```

The names come from `spec.f.js` beside the module, 154 lines of ordinary
FJS that the module's code never sees.

| Name | Says |
| --- | --- |
| `isTree`, `height` | Every node has a B-tree width and all leaves are at one depth |
| `contents` | The values of a tree in order, as a plain array |
| `hasPlace(c)` | The comparison `c` has one place in the list: first `1`, then at most one `0`, then `-1` |
| `match`, `without`, `isSet` | Lookup, removal and insertion said on the list; every other value has to stay the very same object |

The internal functions (`walk`, `up3`, `up5`, `path`, `reduce`,
`reduceValue`, `initValue`, `lookup`) have contracts too. `walk`, for one,
has to answer a node of the same height, or two such nodes with a value
between them.

## What was checked

| Check | Result |
| --- | --- |
| Enumeration: every tree of up to three levels (the empty one, then 2, 12 and 1,872 nodes, up to 26 values), with a key at each value and in each gap | 819,379 calls, none broken, about 17 s |
| Types: each spec as a typed constant under `tsc` | 61 of 61 pass; a spec made wrong on purpose is refused |
| The existing proofs with contracts in force, in 12 directories that use the tree (`btree` itself, `map`, `string_set`, `ebnf`, the tokenizer, parts of the compiler) | 887 proofs pass; 19 calls fall outside a `@requires`, all of them proofs that a wrong input is refused |
| Mutations: 48 one-line errors in lookup, insertion, removal and traversal | Contracts on the enumerated inputs catch 48, the proofs 47 |
| The FJS compiler | Accepts every new and changed file |
| The `stress` proof of `ordered_map` (100,000 insertions) with contracts in force | Did not finish in 5 minutes |

The proofs of `fjs/ir` and of the compiler were not run with contracts in
force.

## What it establishes and what it does not

For trees of up to three levels the check is complete. For higher ones it
says nothing.

Established by running:

- The shape is kept: after an insertion or a removal all leaves are at one
  depth, node widths are valid, and the height changes by at most one.
- The contents are right: lookup finds exactly what a search of the list
  finds; insertion and removal change one place, and the other values stay
  the same objects in the same order.
- Removing a key that is absent answers the very same tree, not a copy.

**Why the enumeration counts as complete at these heights.** This is an
argument, not something a machine checked: the code never looks at the
values themselves, only at the widths of nodes and the sign of a
comparison. So every shape with every place of the key covers every path
of execution at these heights.

### What it means for Lean

The contracts of the internal functions are stated as a proof by induction
would need them: the contract of `walk` for a node rests on the contract of
`walk` for its child and on those of `up3` and `up5`; removal rests on
`path` and on `reduce` over the path. So the lemmas are written down and
have survived the small cases. Nobody has proved the inductive step.

### What the contracts do not say

- That the tree is sorted. The module is given no order, only a comparison
  with one key, so "the key has one place" is a `@requires`. That the
  comparisons of different keys agree with each other is left to the
  callers (`map`, `ordered_map`), and is not written down there yet.
- What happens outside a `@requires`: the module refuses, by a throw, a
  node of a wrong width and a comparison that answered no sign.
- How much work is done: the number of comparisons, of nodes built, and the
  laziness of `values`.

## What came up

1. **A gap in the proofs.** The mutation "on insertion into an empty tree,
   give `g` the key instead of `null`" is noticed by none of 881 proofs in
   12 directories. With it, the first `setReduce` into an empty
   `ordered_map` would store `reduce(value)(value)` instead of `value`. The
   contract of `insert` catches it at once.
2. **A spec cannot name what a callback answered during the call.** The
   first contract of insertion was wrong, and real callers found it: `map`
   passes a `g` that builds a new object each time, and the spec called `g`
   again and compared by identity. Now the stored value is held to `g`'s
   answer only when `g` answers the same value twice; for `map` it is not
   checked.
3. **A refusal has no tag.** 19 proofs pass a wrong node or a wrong sign on
   purpose and expect a throw. Under contracts such a call reads as a
   broken `@requires`, though refusing is what the module promises.
4. **The cost.** A spec walks the tree again at every call. The proofs of
   `btree` take 6.6 s instead of 0.9 s, those of `ebnf` 205 s instead of
   1.6 s, and `stress` of `ordered_map` does not finish. Contracts cannot
   stay in force under every proof as they are.

## Running it

From the root of a tree that has the code of
[sources-tool.md](./sources-tool.md) and [sources-btree.md](./sources-btree.md):

```sh
for d in "" /types /find /set /remove; do
  node --import ./fjs/dev/contracts/register.mjs ./fjs/dev/contracts/check.mjs fjs/types/btree$d
done
```
