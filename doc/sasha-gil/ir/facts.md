# Facts and contracts in the IR

**Status, 2026-12-31.** Proposed. This is stage 3 of the plan for types and
contracts. It builds on "What a type guarantees"
([#5174](https://github.com/functionalscript/functionalscript/pull/5174)),
whose four grounds and whose answers 2 and 3 the owner accepted "for now",
and on "How the IR spells a refined type"
([#5167](https://github.com/functionalscript/functionalscript/pull/5167)).
A prototype exists on a local branch (`local/facts`, on the local branch of
refined types) and is not in the repository: about 150 lines in
`fjs/ir/refined`, `fjs/ir/check` and a new `fjs/ir/facts`. What it was
checked on is [below](#what-was-checked). Names such as `holds`, `promised`
and `promises` are placeholders.

## The problem

In the prototypes a contract such as "this list is sorted" is proven by a
tool that stands above `tsc`, and the compiler takes its answer: a call
whose name ends in `$typed` is read as a call whose contract was proven.
The IR knows no facts, so its checker cannot object. Two points of the
trust inventory are this: the tool's verdict (P5) and the name (P6).

After this stage the IR type of a parameter says which fact it asks for,
and the IR checker decides each call. The tool becomes a helper: it may
suggest where a test is needed, and it cannot make a call pass.

## A fact is a predicate of the module

A **predicate** is an IR function of one parameter of a sealed type that
answers a `bool`. It may be a function of the module or of an interface.
Nothing else defines it: no table of fact names, no meaning outside the IR.

A **fact** in a type names a predicate. It is one more thing that a variant
of a sealed type may hold, beside `items`, `places` and `text`:

```ts
type Fact =
    | ...
    | readonly ['holds', module: string, name: string]
    | readonly ['promised', module: string, name: string, by: 'sampled' | 'trusted']
```

- `holds(P)` is the set of values for which `P` answers `true`. It stands
  only where that was **proven or tested**.
- `promised(P, by)` says that someone promised so. **As a set of values it
  says nothing**: it is the whole variant. So the soundness of the checker
  does not depend on any promise, and a rule that takes a test away cannot
  lean on one, because there is nothing to lean on. It is a mark that
  travels with the value, which is the owner's answer 2.

Printed: `any.only(array).array(of(any.only(number)) & holds(self.isSorted))`.

The order of the grounds is `holds`, then `sampled`, then `trusted`. What
holds goes where a promise is asked for. A promise goes only where the same
or a weaker one is asked for. Nothing goes the other way: the only way up
is a test.

## Where a fact comes from

1. **Tested.** The arm of `true` of a test that asks to be told (`when`
   in the eDSL) sees a local as a value that the predicate holds for,
   where the test is a call of the predicate on that local. This is one
   more case of the single narrowing rule of the checker
   (`fjs/ir/check/narrowing`, a module of the local branch of refined
   types, not on `main`), beside the kind, the count and the text.
   There is no new term: the test is a plain call, so no pass has to be
   trusted to expand it. A plain `if_` narrows nothing.
2. **Carried.** A value keeps its facts through a `let`, a parameter, a
   result. Two arms of a branch keep a fact that both have, on the weaker
   of the two grounds, and lose a fact that only one has.
3. **Promised by a function.** A function may list promises of its result:
   the predicate, the ground and a **reason**, which is required. Its body
   owes the result type without those promises. This is the only place
   where a promise is born, so the promises of a module are the whole list
   of what it takes on trust about facts.
4. **Proven by a rule of the checker.** None yet. The checker cannot
   follow sortedness through a loop, and stage 5 (Lean) is where a body's
   `@ensures` becomes a proof. Until then the result of `merge` is a
   promise.

A fact does not survive what the checker cannot see through: a `push`
gives a builder with no fact, and one level of `refine` proves none.

## What the checker does at a call

Nothing special. The argument's type must be under the parameter's type,
as for any refinement. So a call of a function that asks for `holds(P)`
with a value that nobody tested is refused, with the two types in the
message. The IR has no unchecked way in.

One rule is new, **the weakest premise**: where a parameter's type names a
predicate, each promise in the result of the call is no stronger than the
weakest ground that an argument brought. `merge` promises a sorted list on
the ground "sampled", given sorted arguments. Called with a list that was
only trusted to be sorted, its answer is trusted too.

## A contract in these terms

| In the source | In the IR |
| --- | --- |
| `@requires isSorted(cmp)(a)`, or a parameter of a type that `@holds` it | the parameter of the typed body asks for the fact |
| a call that the checker can decide | a plain call of the typed body, which the checker accepts |
| a call that it cannot | normal build: a call of the general body, no walk (owner, 2026-12-31). Checking build: the predicate is called first, and the typed body follows in the arm of `true` |
| a call from JavaScript | the same (owner, 2027-01-01): the entry of a normal build calls the general body, so the answer is always JavaScript's; the entry of a checking build walks first |
| `@ensures` that the body proves or tests | `holds` in the result type, and the body is held to it |
| `@ensures` checked by laws or by enumerated inputs | `promised(P, sampled)` with a promise whose reason names the laws |
| `@ensures` that nothing checks | `promised(P, trusted)`, with a reason |

A typed body should ask for the weakest ground that it can live with.
While facts choose only between two bodies that are each safe, that is
`trusted`, and the ground then only travels to the list and to the result.

Since the type decides, the name `f$typed` means nothing any more. A
source that spells it gets the same refusal as any other call without the
fact.

## The list of trust

`trustOf(module)` in `fjs/ir/facts` answers a row for each promise: the
function, the predicate, the ground, the reason. A promise that an
imported interface declares of a function's result is a row too. For the
model below the whole list is one row:

```
merge: self.isSorted, sampled: the laws of fjs/types/sorted_list/spec.f.js, checked by running
```

The file that this reason names, `spec.f.js`, holds the laws of the local
contracts prototype and is not on `main` either.

The list is computed, not kept by hand. A build can print it, and a proof
that pins it turns a new point of trust into a changed line in a pull
request. The steps of the method show in it: a row goes from `trusted` to
`sampled` when laws are written, and leaves when the body is proven or the
caller tests.

## What changes in the trust inventory

- **P5** (the tool's verdict) goes: a wrong verdict becomes a refusal by
  the checker.
- **P6** (the name `f$typed`) goes: the type decides.
- **P7** (a normal build does not walk at the JavaScript entry) goes as
  a point of trust: the entry of a normal build calls the general body,
  which asks for no fact (owner, 2027-01-01). Nothing is taken on the
  caller's word, and the typed body is reached only from calls that the
  checker decided.
- **New in the base:** that a predicate answers the same for the same
  value. Values do not change, and a function of the IR has no state, so
  this fails only through a host import. Nothing checks it yet.

## What was checked

A model of `fjs/types/sorted_list` over arrays of numbers, written by hand
in the IR: the predicate `isSorted`, a search `has` that is right only for
a sorted list, and a real `merge`.

- 11 proofs through the whole chain of stages. Taken: a call after the
  test, with a value that holds where a promise
  is asked for, and the join of two arms.
- Refused, each with the expected message: a call with no test; a call in
  the arm of `false`; after a plain `if_`; a test of another value; a sampled value where a
  proof is asked for; a trusted one where sampled is asked for; `merge`'s
  answer where a proof is asked for; `merge` of a trusted list where
  sampled is asked for; a body that does not give what its result says; a
  promise with no reason; a promise that the result does not name; a fact
  that names a function which is no predicate, or does not exist.
- The model runs as WASM on the counting host: 21 answers are right and no
  cell is left alive. A fact changes no emitted code.
- All 1,785 proofs of `fjs/ir` pass. The changed modules compile as
  FunctionalScript and are clean under `tsc`. Line coverage of the changed
  modules is full; one branch in `refined` and one in `check` are not
  covered yet.

## Not done, and limits

- **No lowering writes a fact.** The model is hand-written IR. Reading
  `@requires` and `@holds` from the source into IR types is stage 4, and
  it is also where this joins the two-entries prototype and replaces the
  name mark there. zlib was not tried for that reason.
- **A predicate has one parameter.** `isSorted(cmp)` is a predicate per
  concrete order, as the decision of 2026-12-30 has it for types. A fact
  that relates two values (`d <= daysIn(m)`) has no form yet.
- **A promise is of the first level of the result.** One inside an item or
  a place cannot be promised.
- **The weakest premise is coarse.** It takes the weakest ground anywhere
  in an argument whose parameter names any predicate. A function that
  passes its parameter on answers it at the ground that the parameter asks
  for, so a proof may be forgotten. Both lose precision and never
  soundness.
- **Linking.** A fact names a function of the module. Whether the name
  follows the function when modules are linked was not tried.
- **Stages after the check** are not checked again, so they neither need
  facts nor can break them. If a later stage is ever re-checked, inlining
  a promising function would lose its promise.

## Answers

1. **A promise belongs to a function**, not to a term in the middle of a
   body as Dafny's `assume`: taken as recommended, by the coordinating
   session and not by the owner, so it is open to change. It keeps
   ownership and every pass as they are, and gives each row of the list a
   name.
2. **The list of trust is printed by the compiler and compared in CI**:
   the owner's yes of 2026-12-31. Until a lowering writes facts, a pinned
   proof per module stands in for the file.
3. **The JavaScript entry in a normal build calls the general body**: the
   owner, 2027-01-01. The model has such an entry and the one of a
   checking build; both answer as JavaScript's search does on sorted and
   unsorted arrays, and neither adds a row to the list.
