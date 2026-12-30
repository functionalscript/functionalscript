# One exported function, two entries

**Status, 2026-12-30.** The owner agreed to the scheme and to its default
checks. The pair is not built: no pass makes it from a source. What was tried
is under [What works today](#what-works-today), and it was tried by hand or in
a prototype that is not on `main`. Names such as `f$typed` are placeholders.

An exported function has two kinds of callers. JavaScript may pass anything.
FunctionalScript code compiled with it often passes what the function's types
and contract ask for, and the compiler can sometimes prove that. So the author
writes one function, and the compiler makes an entry for each kind.

## The scheme

The source is ordinary FunctionalScript with JSDoc. The contract is in the
format of [contracts/format.md](../contracts/format.md), itself not decided:

```js
/**
 * @type {(a: number, b: number) => number}
 * @requires {(a, b) => b > 0}
 */
export const f = (a, b) => a / b
```

In the IR it becomes:

```text
f$typed(a: f64, b: f64): f64     the body; b > 0 holds by its callers

f(a: any, b: any): any           the export
  the types and @requires hold   -> box f$typed(…)
  they do not, with @requires    -> throw
  they do not, without           -> f$any(a, b), which answers as JavaScript
```

`f$any` is the same body with every value an `any`, which is how a program's
exports are lowered now.

### Rules

1. **JavaScript sees only `f`.** `f$typed` stays inside the program.
2. **A direct call from FunctionalScript** goes to `f$typed` only where the
   types and all of `@requires` are proven at the call. Any other goes to `f`,
   whose answer is an `any`.
3. **A function used as a value**, as in `xs.map(f)`, is `f`: its caller does
   not know the signature.
4. **JSDoc is a hypothesis.** `f$typed` exists only where the body passes the
   check at the declared types. Where it does not, `f` runs the general body,
   after the checks of `@requires` if there are any.
5. **`f$typed` relies on what `f` checked or the caller proved, and on nothing
   more.** What `f` did not look at stays an `any` in the signature or in the
   body.

By rule 4 `f$any` is made for a function without `@requires`, and for one whose
body fails the typed check. A function with `@requires` and a typed body needs
no general copy.

## What the JavaScript entry checks

| | Normal build | Checking build |
| --- | --- | --- |
| Types and ranges of the arguments | yes | yes |
| Cheap conditions of `@requires` | yes | yes |
| Conditions that walk the data, such as "the list is sorted" | no | yes |
| Facts that a type holds, inside maps and fields too | no | yes |

A condition is **cheap** when its cost does not grow with the data: `b > 0`,
`a <= b`. How the compiler tells is open; the simplest rule is comparisons and
arithmetic on the arguments, with no call of another function.

This replaces an earlier choice of the same day, where the entry always checked
the whole contract. The reason is the cost. The check of sortedness made one
search in an array of 1,000 numbers about 30 times dearer. A check that a map
is a map made a read of 1,000 names take 49 µs in place of 0.2.

Two things follow in a normal build:

- **A broken walking condition goes unnoticed** when JavaScript breaks it. The
  function then does what its code does, and the calls inside it that were
  proven from that condition are not checked either.
- **No generated code may depend on such a condition for memory safety.** It is
  a condition for the logic of the function only. The same holds for a promise
  that was only checked by running.

The type of an array's items is also a walk. In a normal build the entry of
`(a: readonly number[]) => …` proves that `a` is an array, not that it holds
numbers, so an item is read as an `any` and converted or tested at the read.
In the trial an inner function that assumed numbers trapped on 40 of 48 calls
where JavaScript answers.

A function argument cannot be checked at all, only what it answers. So its
answers are `any` inside `f$typed`. Wrapping it at the entry works, but the
function that arrives is then another one, and `===` may tell.

## Which level does what

| Level | Work |
| --- | --- |
| FunctionalScript, before the IR | Reads JSDoc and `@requires`, checks or infers types, proves facts such as `isSorted(xs)` and relations between arguments |
| Lowering to the IR | Makes the entries, and picks `f$typed` or `f` for each direct call |
| The IR | Refuses an unlawful direct call: checks types and ranges of integers |

The pair is in the IR, so the C and WASM emitters need no work of their own.

**The IR checker is not enough to pick the entry.** It refuses a program with an
unproven type or range; it does not turn to `f`. And it knows nothing of the
other conditions: it accepts `nextDay(2n, 31n)`, whose contract says that the
day is in the month. So the lowering has to take the proofs of the level above,
and send a call to `f` where one is missing.

Without the compiler there is one entry. A source run by Node has the code its
author wrote, and its contracts are checked only if a tool puts the checks in.

## What works today

**On `main`**, seen on `f77cbae`:

- A program may have exports of both kinds: those that the
  [table of signatures](../../../fjs/ir/README.md#how-a-program-is-made) types,
  and the rest, which take and answer `any`.
- A direct call with an unproven type or range is refused, and so is a typed
  body that does not answer its declared type.
- A range that one function answers proves the argument of the next. This was
  seen with the one-line change named under [Gaps](#gaps-in-the-ir).
- A typed function used as a value answers as JavaScript does (`reduce` with
  strings and `null` was tried), so rule 3 needs nothing new.

**By hand, in a trial of four programs.** Both entries were written in the
source. The WASM build answered as JavaScript on all 657 argument lists where a
failed check leads to the general body. A throw in its place differs on every
call outside the contract, which is what `@requires` now asks for.

**In a local prototype** of facts, which works on the source and not on the IR:
it proves conditions such as `isSorted(xs)` and "this tree is a map" at calls,
from contracts, tests in the code, types and laws. It then writes a copy of the
FunctionalScript source with a check where nothing is proven. In `ordered_map`
all calls are proven, by promises that were checked by running. That copy checks
everything at the JavaScript entry, as the checking build here would.

**Not built:** the pair from one source, a table of signatures read from JSDoc,
the choice of the entry at each call, the two builds, and the test for a cheap
condition.

## Gaps in the IR

Found by the trial. Each narrows which functions can have a typed entry:

- `typeof x === 'number'` does not narrow an `any`; the entry has to convert.
- `a && b` does not narrow a range, while two nested `if`s do.
- A loop's counter cannot have a range.
- An `any` that holds a bigint does not go to a range and back, so a function
  of integer ranges has no JavaScript entry yet.
- Two arms of different ranges meet as an `any` in a program. The trial needed
  a one-line change, without which the calendar program is refused.
- A signature takes no objects or tuples.
- `f64` does not say "a whole number".

Of 41 `@requires` in the contracts written so far, 8 are a range of one
argument, 2 relate two values and 31 walk the data. So most of the proofs come
from the level above the IR.

## Speed

Typed entries are for contracts first. Of three programs measured only the
greatest common divisor became faster (59 to 44 ms in C, 89 to 78 in WASM).
A search in an array became slower in C, 8.4 to 13.7 ms; why was not looked for.

## Open questions

1. **Curried functions.** `a => b => …` answers a function after its first call,
   and by rule 3 that function is general. Of the exported functions written
   as arrows, 433 of 2,595 are curried, and 78 of 238 under `fjs/types`. A
   typed entry could take all the arguments of a full call at once.
2. **What counts as cheap**, and whether the author may say so.
3. **A condition with both parts**, as `b > 0 && isSorted(xs)`: check the cheap
   part alone, or ask for two tags.
4. **How a normal build says what it leaves out**: a list from the compiler of
   the conditions that no entry checks.
5. **The contract format**, which waits for a discussion with Sergey
   ([open questions of the contracts](../contracts/README.md#open-questions)).

## Order of work

1. The pair for functions of simple values with no `@requires`: signatures from
   JSDoc, the three functions, and the choice at each direct call.
2. Cheap conditions of `@requires`, and the throw.
3. The checking build, and proofs from the level above.
4. Curried functions.
