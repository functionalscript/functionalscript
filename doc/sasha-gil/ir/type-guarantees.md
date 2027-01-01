# What a type guarantees

**Status, 2026-12-31.** Proposed, with the owner's first answers to its
three questions ([below](#the-owners-answers)). This is stage 1 of the plan
for types and contracts.
It builds on [two-entries.md](./two-entries.md), whose scheme is agreed, and
on refined-types.md
([#5167](https://github.com/functionalscript/functionalscript/pull/5167)),
whose four choices are agreed. It defines no new spelling of a type. The
list of what is taken on trust today is [trusted.md](./trusted.md). Facts
were checked on `main` at 7294ea5 and on the local prototypes (branch
`local/joined`).

## The rule

**A type or a fact says only what was proven, tested, or openly marked as
taken on trust.**

Both earlier notes have it in part: rule 5 of two-entries.md ("`f$typed`
relies on what `f` checked or the caller proved, and on nothing more") and
"a type says only what was proven" of refined-types.md. This note says what
the words mean, so that each later stage can be held to them.

## What a statement is

- **A value does not change.** FunctionalScript values are immutable, so a
  statement that was true of a value stays true.
- **Identity is an open premise.** To hold one value as an array in one
  place and as a product in another, nobody may observe which object it
  is. The specification now makes [object
  identity](../../../spec/principles/identity/README.md) an exception to
  JavaScript: two values of equal content made separately may be one
  object, and a comparison that answers `true` promises equal content. It
  does not say that one value may compare unequal to itself, which is what
  a program sees when a product is written out as an array twice. That
  part is still point P9 of [trusted.md](./trusted.md).
- **A type is a set of values.** `any.only(number)` is the numbers,
  `int(0, 9)` ten integers, an array of numbers the arrays whose every item
  is a number. A subtype is a subset. This is how `main` reads a type
  already ([fjs/ir/README.md](../../../fjs/ir/README.md#types)).
- **`e : T` is a statement about every run.** In each run that reaches the
  term `e`, the value that `e` gives is in the set `T`, as long as the
  [base](#the-base) holds. A parameter's type is what each caller owes, and
  a result's type is what the body owes.
- **A refinement is a statement at a place of use**, not a property that a
  type is born with (refined-types.md). The same value may be seen under
  several refinements, all of them true.
- **A fact is a statement too.** `isSorted(cmp)` names the set of lists
  that the predicate answers `true` for. It differs from a shape in one
  thing: its test walks the data, and the IR has no function that performs
  it. So where it comes from matters more.

A type does not say how a value is held (a tuple as an array or as a
product is a choice of the lowering), that a function ends, or what
JavaScript will pass to an export.

## Three properties

1. **Soundness.** No run shows a value outside the type that the checker
   gave its term. Everything below serves this one.
2. **A type changes no answer.** The meaning of a program is what its
   general body answers, which is what JavaScript answers but for the
   [listed differences](../../../spec/principles/compatibility/README.md) of
   FunctionalScript. A typed path is taken only where it answers the same.
   The one exception is written by the author: a broken `@requires` throws.
   The typing of a program is the same in a normal and in a checking build.
3. **A refusal, not a guess.** What cannot be established stays `any`, goes
   to the general body, or is refused with a reason
   ([DESIGN.md §10](../../DESIGN.md#10-refuse-what-you-cannot-handle)).

## The four grounds

A statement stands on one of four grounds.

| Ground | What stands behind it | Examples |
| --- | --- | --- |
| **Proven** | The checker derives it by its rules from other statements | the range of `add(a, b)`; an arm after `lt(i, n)`; an item read from an array that was built of numbers |
| **Tested** | A test in the running program stands on every path to the place, in every build | a `match` on the kind; the JavaScript entry's test of a number; the yes arm of `refine`; the array's mark |
| **Sampled** | It was checked by running, on some inputs or in some builds only | a contract checked on enumerated inputs; a `@law`; a walk that only a checking build makes |
| **Trusted** | It is declared, and nothing in the program or the checker stands behind it | a cast taken on its word; a rule tied to a function's name; a type that `tsc` accepted |

Two rules follow.

- **The weakest premise.** What is derived from several statements stands
  on the weakest ground among them. A read of an item of "an array of
  numbers" is proven only if "an array of numbers" was proven or tested.
- **What may rest on what.** Only a proven or a tested statement may take
  away a test that keeps memory safe: a bounds test, a kind test, a read of
  a box as a float. A sampled or a trusted statement may only choose
  between two bodies that are each safe on every input, or be reported to
  the author. This is the second consequence in two-entries.md ("no
  generated code may depend on such a condition for memory safety"), stated
  for every ground.

Sampling is evidence and it is worth having: the contracts on the B-tree
caught 48 of 48 mutations. It is not a proof, and the IR must be able to
tell the two apart.

### The base

"Proven" is always relative to something. The checker's own rules, the
emitters, the runtime's modules that read memory, and the host are not
proven by anything in the repository. They are the **base**: trusted, but
listed, each with the evidence that it has and the way to narrow it
([trusted.md](./trusted.md#the-base)). A point of trust that is not in the
list, or is in it with no reason, is a defect.

## What `refine` proves

`refine(a, T)` is the checked cast of refined-types.md. Its ground is
**tested**, and only as deep as the test goes.

| The yes arm knows | By which test |
| --- | --- |
| which variant `a` holds | the interface's `kind` |
| the count of places | the length |
| the kind of each place | `kind` of each item read |
| the text of a place that is one string | equality of strings |
| the kind of all items | only where the interface has one test that answers for all, as the array's mark |

It proves nothing of what lies deeper (a place that is itself a tuple, a
named type past one unfolding), nothing of a fact, and nothing in the no
arm, which sees `a` at the type that it had.

It rests on two things of the base: that the testing functions of the
interface answer truly, and that the pass which expands `refine` writes
the tests that its type speaks of. The second can be made smaller; see
[finding 2](#what-this-changes-in-the-next-stages).

## At the edge of a program

| Who calls | What makes the parameters' types true | Ground |
| --- | --- | --- |
| JavaScript, through `f` | the entry tests kinds, ranges, cheap conditions | tested |
| JavaScript, a walking condition or a fact in a type | a checking build walks; a normal build does not look | sampled; trusted in a normal build |
| FunctionalScript, a direct call of `f$typed` | the checker proves the types at the call | proven |
| FunctionalScript, a contract at the call | today the contracts tool's word, above `tsc` | sampled or trusted |

The last row is the weakest place of the prototypes, and stage 3 of the
plan (facts and contracts in the IR) is what replaces it.

## What this changes in the next stages

Found while making the list. Each is a proposal, and the threads that own
the work were told.

1. **The IR has no mark of a ground.** A type that came from a trusted cast
   reads exactly as one that was proven. Today this does no harm for facts,
   for one reason only: the IR knows no facts, so no generated code can
   lean on one. Stage 3 puts facts into IR types, and from then on the
   rule "what may rest on what" needs something to check it. The simplest
   form: an IR type holds proven and tested statements only, and a fact
   that is merely sampled is a shape of its own (say `promised`), which no
   rule may use to take a test away.
2. **`refine` can be checked after it is expanded.** refined-types.md has a
   pass that expands `refine` and is right "once, for the pass". If the
   pass runs before `check`, and the checker narrows on the plain tests
   that it wrote (a `match` on a function that the interface marks as a
   test), then the pass leaves the base: a wrong expansion is a refusal,
   as a mistake of the lifetime pass is today.
   The local prototype was built this way the same day: `refine` is the
   first stage and writes plain tests, and the checker narrows by a rule of
   its own. What that rule still believes is the interface: the relations
   on signatures and the `kind` of a sealed type (finding 3, and B5 of
   trusted.md).
3. **A relation on a signature is a declaration.** Choice 3 of
   refined-types.md moves the rules from names in the checker to relations
   in the interface, which removes one trust (a name) and states another
   openly: that the component's bodies keep the relation. Each component
   owes evidence for each relation that it declares, as a proof that builds
   a value, reads it back and compares it with the type.
4. **The compiler picks the typed body by a name.** In the prototypes a
   call that names `f$typed` is taken as a call whose contract was proven.
   The mark should be data that only the compiler writes, not a name that
   a source may also spell.

## The owner's answers

Given on 2026-12-31, each "for now", so each may be revisited.

1. **Four grounds, and these names:** rather yes. The owner reads them as
   steps of a method: a fact is first trusted, then sampled, then proven,
   and the code and the contract stay as they are while the ground changes.
   "Tested" is not a step between the last two: it is as sound as a proof,
   and is paid for at every run.
2. **A sampled fact lives in the IR with a mark of its own:** yes.
3. **A checking build's walk does not make a fact tested:** yes. A *walk*
   here is a check whose cost grows with the data, as reading every item
   of a list to see that it is sorted; only a checking build makes one at
   the JavaScript entry. The ground of a statement is the one that it has
   in a normal build.

The questions as they were asked:

How other systems answer the same questions is in
[type-guarantees-compared.md](./type-guarantees-compared.md).

1. **Four grounds, and these names?** A fifth was considered and dropped:
   "built so" is proven, given the relations of the interface.
2. **Where a sampled fact lives in the IR** (finding 1): a shape of its
   own, as recommended, or not in the IR at all until it can be proven.
3. **Is a checking build's walk enough to call a fact tested in that
   build?** Recommended: no. The typing is the same in both builds, so the
   ground of a statement is the ground that it has in the weaker one.
