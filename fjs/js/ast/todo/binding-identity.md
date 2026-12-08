## A binding is its number

**Priority:** P1 — precedes precomputation
([#4111](https://github.com/functionalscript/functionalscript/pull/4111))
**Status:** open — proposal, awaiting the task owner's decision

### Problem

FAST tells bindings apart by which object each is.
[`types.ts`](../types.ts) declares

```ts
/** Identity is object identity; the index only supplies deterministic presentation. */
export type BindingId = { readonly index: number }
export type LoopTarget = { readonly kind: 'loop'; readonly index: number }
export type FunctionTarget = { readonly kind: 'function'; readonly index: number; readonly member?: number }
```

and the [README](../README.md) says "equal indices do not alias bindings".
Producers and passes rely on it: they make different bindings with equal
content.

```js
const binding = () => ({ index: 0 })              // returns
const binding = (index = 0) => ({ index })        // memo
const id = () => ({ index: 0 })                   // edag/from_fast/control_flow
context.parameters.map(binding => ({ ...binding })) // edag/to_fast: a copy, to be another binding
```

Under the [value-identity proposal](../../../../spec/todo/value-identity.md)
a program may not rely on two values of equal content being two objects.
An executor that shares equal values, as precomputation does, makes those
bindings one: `() => ({ index: 0 })` reads no argument, so it is evaluated
once. A reference then resolves to the first table entry of that content,
and the compiler reads another local, silently.

The [identity audit](../../../../todo/identity-dependence.md) found about
330 places that compare, search or key by these objects, in `fjs/js/ast`,
`fjs/edag/to_fast` and `from_fast`, `fjs/ir/from_fast`, `fjs/rust/serializer`
and `fjs/compiler/parser`. It is the largest cause there, and the same
design as the `reference` that `fjs/ebnf` gave up.

### Proposal

**A binding is a number, unique within its tree.**

```ts
/** Unique among the bindings of one FAST tree, nested functions included. */
export type BindingId = number
```

A number has no identity apart from its content, so nothing can rely on
one. Two bindings are the same binding exactly where their numbers are
equal, on every executor.

**Why a number and not a unique `index` in the object.** With the object
kept and its index made unique, every one of the 330 places has to change
from `a === b` to `a.index === b.index`, from `includes(b)` to
`some(x => x.index === b.index)`, and from a reference map to a map by
index, and a place missed is still wrong on a sharing executor with
nothing to show it. With a number, `===`, `includes`, `indexOf` and the
maps of `types/map` and `types/set` already compare by content: those
places stay as written and become right. What changes is where a binding
is made, about thirty places, and where `.index` is read.

**A supply of fresh numbers.** A pass that needs a new binding takes the
next number after every binding of the tree it was given.
[`prepare`](../prepare/module.f.js) does this already, `fresh(next, count)`
from the largest index present. Each producer and pass does the same:
count once on entry, then thread the count through its own state. Nothing
is carried between passes, so their signatures stay as they are.

**What a copy meant.** Where a pass copies a binding to make another one,
`({ ...binding })`, it takes a fresh number. Where it copies an index to
tie a new binding to an old one for presentation, `{ index: target.index }`,
the tie goes: presentation is the serializer's, which numbers names by
first occurrence as it does now.

**Targets.** A loop target and a function target are compared the same
way, about fifty places, and are made with equal content less often but in
the same manner (`functionTarget = () => ({ kind: 'function', index: 0 })`).
The same rule: unique within the tree, compared by content. Whether they
become numbers too is an open question below, since a function target
carries a group member.

### Order of work

The type cannot change first: with today's equal indices, equal numbers
would collide at once. So:

1. **A check.** [`unique`](../unique/module.f.js)'s `collisions(tree)`:
   the indices more than one declaration of a tree has. Used in proofs, it
   lists what still collides.
2. **Unique indices, objects kept.** Each producer and pass mints from the
   supply. Behaviour is unchanged, since identity still decides, and the
   check turns green one module at a time: the parser's scope, `sugar`,
   `returns`, `memo`, `prepare/joins`, `invocation`, then `edag/to_fast`
   and `from_fast`. One pull request each.
3. **The type becomes a number.** One mechanical pull request: the minting
   sites and the `.index` reads. The comparisons do not change.
4. **Targets**, by the same three steps.
5. The README and `types.ts` say that the number is the identity.

Each step leaves the tree working, and the check is what says a step is
done.

### Open questions

1. **Targets as numbers.** A loop target can be a number as a binding is.
   A function target has `member`, read in six places of `fjs/js/ast`. It
   could stay a record compared by content, or be a number with the member
   kept on the function. To settle when step 4 is reached.
2. **The scope of uniqueness.** Proposed: one tree, nested functions
   included, because a capture pairs an inner binding with an outer value
   and both meet in one map. A whole module is one tree at the parser and
   one per function later. If two trees are ever compared with each other,
   it has to be wider.
3. **Reference maps.** `types/ref_map` holds object keys only, and FAST
   uses it for bindings in a few places. With numbers those become
   `types/map`. Whether a map by number is fast enough where the reference
   map was chosen for speed is to measure.
4. **Where a pass starts counting.** A pass given a function or a block
   numbers after the bindings of what it is given
   ([`unique`](../unique/module.f.js)'s `after`), and knows nothing of
   what its caller declares around that: a parameter the body does not
   read, a binding of an enclosing block. Such a binding can get the
   number of one the pass makes. `prepare` avoids it for the functions it
   prepares itself, which take no number their parent has, by one count
   through the preparation; a caller that prepares a body apart from its
   function does not, and a host proof that did was renumbered. Either
   every such pass takes its start from the caller, or a pass is only
   ever given a whole tree. Open.
5. **Other node identities.** The audit also found tables joined back to
   statements, loops and functions by object, which fail only if one
   object becomes two. They are not part of this proposal.

### Tasks

- [ ] The task owner's decision on the proposal.
- [x] The check: [`unique`](../unique/module.f.js)'s `declared` and
      `collisions`, with proofs. On what `edag/to_fast` answers for a group
      of two functions it names both members' indices: a member's
      parameter has its peer's index.
- [ ] Unique indices from each producer and pass, one pull request each.
  - [x] `fjs/edag/to_fast`'s `fromAnalysis`: a group's members, a loop's
        entry parameters and the roots before the last of a comma each
        have a range of their own.
  - [x] `fjs/edag/to_fast/tail`: the bindings that select a recipe come
        from a supply its caller gives, counted through the conversion.
  - [x] `fjs/edag/to_fast/join`: the result of each join comes from a
        supply its caller gives, counted through the conversion. The
        binding nothing reads, `{ index: -1 }` then, is no binding now,
        `null` (below).
  - [x] `fjs/js/ast/invocation`: the transition a self call becomes
        makes no binding; its argument vector's is the caller's to give.
        `to_fast/tail` gives one from its supply, and the
        `selectedFailure` tail fixture no longer collides.
  - [x] `fjs/js/ast/returns`: each binding is numbered from the supply of
        its run ([`task`](../task/module.f.js)'s `fresh`), which starts
        after every binding the tree given declares or reads
        ([`unique`](../unique/module.f.js)'s `after`) or where the caller
        says. `prepare` says: after its own count.
  - [x] `fjs/js/ast/memo`: each binding is numbered from the supply of
        its run, which starts after every binding of the block or function
        given, the lazy bindings it is told of and the self. Where it
        exposes an operation's operands or lifts a recipe's returns it
        binds `returns`' task forms (`_exposeOperandsTask`,
        `liftReturnsTask`) in the same run, so one count covers both. The
        fresh self and a recipe no longer copy an index.
  - [x] `fjs/js/ast/prepare`: one count runs through a preparation. A
        function's fresh self and memo cells (`_freshSelfFrom`,
        `normalizeLazyReturnsFrom`) and its joins' continuations are
        numbered from the region's count, and its own slots after them, so
        a function made inside another takes no number its parent has.
  - [x] `fjs/js/ast/sugar`: one count runs through a normalization, given
        to each function as `next` and answered with its result. It starts
        after the source's own bindings, and `sugar` passes it to
        `_exposeOperands`. `logicalChoice` takes its binding from the
        caller.
  - [x] `fjs/js/ast/prepare/joins`: `_immutableJoin` numbers its
        continuation from a start its caller gives, or after the
        function's bindings, and copies no index.
  - [x] `fjs/ir/from_fast`: the binding that stands for a receiver,
        `{ index: -1 }` before, is `standIn(scope)`: a half below zero,
        less how many bindings the scope holds, `-0.5 - n`. A FAST binding
        is a whole number, so a stand-in is the number of none, and one
        made in another's reach, a call in a call's argument, has another.
  - [x] `fjs/edag/from_fast`: a conversion is one run, whose supply
        starts after every binding of the tree and the environment given.
        Each function's lifted returns, memo cells, owning invocation
        loop, completion packets and resolved root, each block's memo
        cells and packets, and each loop's aggregate helper are numbered
        from it, through the task forms of `returns`, `memo`,
        `loop/owning` and `loop/completions`, so no two calls number
        alike. `loop/owning` copies no index, and `invocation/tail`
        numbers a comma's operands from where its caller says. The
        fixtures of `control_flow` number their bindings.
  - [x] **The parser's source bindings.** A source binding was numbered
        within its function, and a pattern's ids `0..count` for each
        pattern, so nearly every binding of a module shared its index with
        another. A source binding is numbered by where its token stands,
        `-(line * 2 ** 32 + column)`
        ([`sourceBinding`](../sugar/pattern/module.f.js)): the name's
        token, a pattern's bracket, a discard's token, an import's local
        name, a `for…of`'s `for`, a group member's name; an empty
        pattern's check, which has no token, takes the place after its
        brace. No two tokens stand in one place, so no count is threaded
        through the scopes the parser builds apart, and a pattern planned
        twice is numbered alike, which a count could not give. The
        numbers are negative, so what `sugar` makes, counted from zero,
        is apart from every source binding whatever the layout of the
        text. `parser/groups` knows a member by its place in the run
        where it read its index.
        [`sourceCollisions`](../../../compiler/parser/unique/module.f.js)
        is the check: empty on what the parser answers.
- [x] `BindingId` as a number: the type in [`types.ts`](../types.ts) is
      `number`, and a maker answers the number where it answered an
      object with `index`.
  - The reference map of [`fjs/js/ast`](../module.f.js)'s positions is a
    `types/map`. The JavaScript serializer numbers its capture aliases
    and source links after every binding it prints, where it made
    objects. `rust/serializer` names a binding by its number and a
    target by its index. `compiler/graph` draws a binding's node from a
    table by number, a number among a node's children being a literal.
  - The binding nothing reads of `edag/to_fast/join` is no binding,
    `null`: as `-1` it was the number of a root's rest, and any number
    is some binding's. `fjs/edag/rust` numbers the bindings it supplies
    downward from `-0x100`, where they ran into `fromAnalysis`'s ranges
    before; `fromAnalysis` now keeps apart from whatever it is supplied
    (next).
  - `fromAnalysis` numbers apart from what its caller supplies, the
    external bindings and an invocation's: what it makes is above all of
    them, from `origin`, and its root's own are below all of them, from
    `floor`. A node's range is as wide as the most captures a function
    has, or a group's peers and captures: captures that are literals are
    no nodes, and a range the node count wide ran into the next part.
  - [`sourceBindings`](../../../compiler/parser/unique/module.f.js) reads
    the declarations a parsed module states and the item of each
    `for…of` its blocks hold, where it took every object of one `index`
    for a binding.
  - The proofs' fixtures number their bindings apart where they made
    equal objects. What still declares one number twice in a tree
    declared one object twice before.
- [ ] Targets.
- [ ] README and `types.ts`.

### Related

- [`../../../../todo/identity-dependence.md`](../../../../todo/identity-dependence.md)
  — the audit, section 1.
- [`../../../../spec/todo/value-identity.md`](../../../../spec/todo/value-identity.md)
  — the rule.
- [`../../../../spec/design/function-groups.md`](../../../../spec/design/function-groups.md)
  — the same change made for grammar rules.
