# Contracts: the format and how it is checked

What the prototype of 2026-12-27 reads and does. The code is in
[sources-tool.md](./sources-tool.md). Nothing here is decided
([README](./README.md#open-questions)).

## The tags

```js
/**
 * @requires {b => b > 0n}
 * @requires {b => v => v >= 0n}
 * @ensures {b => v => r => (r - 1n) * b < v && v <= r * b}
 */
export const divUp = b => v => (v + b - 1n) / b
```

- **`@requires`** is a function of the parameters, called as the function
  itself is called: `a => b => …` for a curried one, `(a, b) => …` for one
  that takes both at once. It may stop at an earlier call, so a wrong first
  argument is refused before the second is given.
- **`@ensures`** takes every parameter and then the answer in a call of its
  own. Both tags must answer exactly `true`.
- **`@spec { isSorted } from './spec.f.js'`** in a module's documentation
  imports a name for the specs alone. The module's own code never sees it,
  so a module does not grow an import that only its documentation uses.
- A spec stands in the documentation of a module-scope constant, exported
  or not. A tag anywhere else is refused, not skipped.
- A spec sees the module's scope, so it may call the function it describes:
  `r === b * factorial(b - 1n)`. While a spec runs, the functions it calls
  are not checked.

A spec is an FJS function and nothing more. What it needs beyond the
module's scope is ordinary FJS in a `spec.f.js` beside the module: slow,
plain definitions that the answers are held to, such as "the values of a
tree in order" or "whether a list is sorted".

## How a module is checked

1. **Reading.** `contracts(options)(path)(text)` tokenizes the module with
   the FJS tokenizer, so a tag inside a string or a `//` comment is not a
   tag, and finds each documentation comment that has a spec and the
   constant after it.
2. **Rewriting.** The constant's value is wrapped:
   `const f = $contract('path: f', [[kind, levels, spec, source], …])(value);`
   and the `@spec` imports are added. The module's text is otherwise
   untouched, so line numbers hold.
3. **Loading.** `node --import register.mjs <program>` installs a load hook
   (`module.registerHooks`) that rewrites every `.f.js` with specs as it is
   imported. Any program then runs with its contracts in force: the proofs
   of a directory, a build, a command.
4. **Running.** The wrapper checks each `@requires` at the call it belongs
   to and each `@ensures` when the last call answers. A broken one throws
   where it breaks, and is also reported when the process exits, which then
   fails: a proof may expect a throw at that place and swallow it.

Two ways to use it:

```sh
# every combination of the inputs that a directory's inputs.f.js lists
node --import ./fjs/dev/contracts/register.mjs ./fjs/dev/contracts/check.mjs fjs/types/bigint
# any program, here the proofs of the current directory, with each call checked
node --import <root>/fjs/dev/contracts/register.mjs <root>/fjs/fjs-preview.mjs t
```

A directory's `inputs.f.js` exports `inputs`: for a function by its name,
the argument lists of each of its calls. The runner calls the function on
every combination. A call that the function's own `@requires` refuses is
counted as outside and is no failure; any other throw is one, as is a
function that no combination reaches.

## Types of the specs

The reader also answers the module with each spec as a typed constant at
its end:

```js
/** @type {import('…/types.ts').Ensures<typeof divUp, 3>} */
const $divUp2 = b => v => r => (r - 1n) * b < v && v <= r * b
```

`Requires<F, N>` and `Ensures<F, N>` are computed from the function's own
type, so `tsc` over such a copy checks every spec against the function it
belongs to. It was run by hand on a copy of the tree; no command does it
yet. For a generic function the type parameter becomes `unknown` in the
spec, which still catches a wrong field or a missed `null`.

## Choices made while building

- **The answer in a call of its own.** formal-verification.md sketched
  `@ensures {(a, r) => …}`. That cannot be written for a curried function
  or one with a rest parameter, and most FJS functions are curried.
- **`@spec` for imports.** Prepending an import to the module would do,
  but in the typed copy an import before the module's first JSDoc comment
  breaks that comment's `@import` types, and a module should not import
  what only its documentation uses.
- **Refuse, do not skip.** A tag in a place where it can mean nothing, or
  one that is not a function of the right shape, stops the load.

## What it does not do

- It checks the inputs it is given and proves nothing of the others.
- A list that is a thunk is read to its end by a spec, so an infinite one
  hangs.
- `@invariant` of a loop and `@decreases` are not read.
- An `@ensures` cannot name what a callback returned during the call. It
  can call the callback again, which gives another object when the callback
  builds its answer ([btree.md](./btree.md#what-came-up)).
- There is no tag for "throws on this input".
- A spec that walks a whole structure runs at every call, so its cost grows
  with the structure ([btree.md](./btree.md#what-came-up)).
- The FJS compiler accepts `module.f.js` of the tool; the host half
  (`runtime.mjs`, `register.mjs`, `check.mjs`) is Node only.

## The demo page

One HTML file where a module, its contracts and its inputs are edited and
checked in the browser by the same code: the tool is compiled by the FJS
compiler and runs in a worker. Its sources are in
[sources-tool.md](./sources-tool.md#the-demo-page).
