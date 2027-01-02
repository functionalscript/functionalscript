# How the IR spells a refined type

**Status, 2026-12-31.** The owner agreed to the four choices of this note.
Nothing of it is on `main`. It is written before the local prototypes of typed
arrays and tuples move to `main`, so that they move in this spelling. The
facts were checked on `main` at 749117782a and on those prototypes.

The same day a local prototype built steps 1 to 3 of the [order](#order). It
is not on `main` and no pull request holds it. Where the prototype settled
something that this note had left open, the text says "in the prototype":
the order of the `refine` stage, the mark `told`, and
[narrowing](#narrowing-one-rule-on-a-mark). Those parts may still change
before the code is proposed.

## What a refinement is

A sealed type is `['sealed', module, name, only]`. Its `only` part is a
refinement already: `any.only(number)` holds some of the variants of `any`.
The interface declares the variants, a `match` on the interface's `kind`
proves which one a value holds, a subtype is a subset and a join is a union.

The prototypes refine what one variant holds: an array whose items are
numbers, an array of exactly these places (a tuple), a string that is one
given text. This note says how the IR writes such a type, who gives it its
meaning and where a value of it comes from.

A refinement is not an inborn property of a type. It is a statement about a
value at a place of use: a parameter, a result, an arm after a test. The type
of a function in an interface stays as it is (`item` answers `any`), and the
refinement lives on the type of a term. Values do not change, so a statement
that was proven does not expire, and one value may be seen under different
refinements at different places, all of them true.

## What the prototypes do, and why it does not stay

| What | In the prototypes | The trouble |
|---|---|---|
| An array of numbers | a fifth part of the type, a list of item kinds | not in `types.ts`, read through `any` casts |
| A tuple | a sixth part, the places; a place is a type of Any or `['text', s]` | the same, and a second form of a place for one string |
| Reading an item | the checker looks for a function named `item` or `place` | another Containers component with another name loses the type silently |
| "These are numbers" | the checker trusts a function named `as_numbers` | the same |
| "This is a tuple" | `as` to a tuple type is taken on trust, the test is written by hand beside it | a mistake in the hand-written test gives a read with no bounds test |
| `as` is a borrow | taught to `lifetime` and to `check/owned`, each on its own | one rule in two places |
| Subtype, join, narrowing | inside `check/module.f.js` | that file is near the 131,072-byte limit |
| Joining two arms | keeps the item kinds of both, drops the places | `['ok', x]` joined with `['error', e]` forgets which tag goes with which value |

The checker also writes `['sealed', 'Any', 'any', ['string']]` itself, so it
knows a module and a variant by name.

## Choice 1: one typed part, alternatives in the type

```ts
type Sealed = readonly ['sealed', module: string, name: string,
    only: readonly string[] | null, refined?: Refined]

/** What the values of some variants hold, one entry per variant. */
type Refined = readonly (readonly [variant: string, readonly Alternative[]])[]

/** Every shape of it holds. */
type Alternative = readonly Shape[]

type Shape =
    | readonly ['items', Place]              // each item is of this type
    | readonly ['places', readonly Place[]]  // exactly these places
    | readonly ['text', string]              // this one string

/** A type, or the name of one in the module's table. */
type Place = Sealed | readonly ['named', string]
```

Printed: an array of numbers is `any.only(array).of(any.only(number))`, and
`['ok', number]` is
`any.only(array).as([any.only(string).text("ok"), any.only(number)])`.

- **Bound to a variant.** Narrowing that drops `array` drops its refinement
  with it. The prototype has a separate branch for this.
- **One string is no special case.** It is a refinement of the `string`
  variant, not a second form of a place.
- **An item is a type, not a list of kinds.** An array of tuples and a tuple
  that holds an array of numbers need no new part.
- **Alternatives.** A variant has a list of alternatives, and the shapes of
  one alternative hold together. A join keeps two alternatives apart only
  where one thing tells them apart: the length, the kind of one place, or the
  text at one place. That is what `refine` tests in one level. In the census
  of declared tuple unions this tells apart 231 of 244. Otherwise the join
  merges the two place by place, which loses precision and never soundness.
- **One level without a name.** A type with no name nests one level: a place
  of a place is a plain type or a name. A loop such as `x = ['a', x]` would
  else grow a type without end. Deeper types go through a name. This limit
  is a first guess and is to be changed if practice shows it is wrong.
- **Emitters do not change.** The carrier is the same. C and WASM do not read
  this part, as they do not read `only` today.
- **Room.** A whole number in `number`, a function of a known signature, an
  object of known fields and a named fact such as `isSorted` are new forms of
  `Shape`, not a seventh and an eighth part of the type.

The algebra (subtype, join, narrowing, printing) lives in one module, for
instance `fjs/ir/refined`, and not in `check/module.f.js`. Subtype and join
over alternatives will be the largest part of it. Its size was not estimated.

Refused: positional parts as in the prototypes, since each new refinement
edits subtype, join, narrowing and printing and the parts stay untyped. And a
constructor of its own, `['refined', base, by]`, since each place that asks
`t[0] === 'sealed'` (lifetimes, ownership, both emitters) would have to learn
to take the wrapper off.

## Choice 2: no trust, a checked `refine`

A value gets a refined type in four ways, and none of them is trust:

1. **Built so.** The builder functions of the interface (choice 3).
2. **Read.** A reading function of the interface on a refined value.
3. **Tested.** A new operation `refine(a, T)`: its yes arm sees `a` at what
   one level of testing proves of `T`, its no arm sees the type it had. The
   checker types it with no trust, since it is a checked cast by definition.
4. **Forgotten.** Plain subtyping: a tuple goes where an array is asked for.

`refine` does not reach an emitter. A stage of the pipeline expands it into
plain terms through the testing functions of the interface: the kind, the
length, the kinds of the places, the equality of a string. That the
expansion is right is proven once, for the stage, and not for each
hand-written test.

In the prototype that stage, `fjs/ir/refine`, is the first of the pipeline,
before the checker, and nothing trusts it. It takes a plain module and
answers a plain module: `refine(e, T, x, yes, no)` becomes `let x = e` and a
choice on the tests, written with the functions that the interface marks
`counts`, `reads` and `equals`, and with `kind`. The checker never sees a
`refine` and refuses one. It reads the tests as it reads any other term and
works out the type of the yes arm itself, by the rule of
[narrowing](#narrowing-one-rule-on-a-mark). So a mistake in the expansion
cannot give a type that the tests do not prove: at worst the checker refuses
the module. The stage refuses a `refine` whose tests need a function that the
module does not import.

**A type says only what was proven.** The test is one level deep, so the
type of the yes arm is one level deep too, in every build. Of a place it
keeps the kinds and, for a string, the text. What `T` says deeper is cut: a
place that is a tuple, an array of some items or a named type is seen as its
plain kinds, and becomes more by a `refine` of its own where it is unpacked.
This is rule 5 of [two-entries.md](./two-entries.md): nothing is relied on
that was not checked or proven. So the items of an array stay `any` after a
`refine`, unless the interface has a testing function that answers for all
of them, as the lazy mark of an array does; a target that asks for items
with no such function is refused. Deeper types on a value come only from
ways 1 and 2: it was built so, or read from a value that was.

A checking build walks the whole value at the entry and throws where it
does not fit. That is one more check, and it does not change a type: the
typing of a program is the same in both builds.

The value in the yes arm is the same value under another type, a borrow. That
rule is written once in `fjs/ir/view`, which `lifetime` and `check/owned`
both read. In the prototype the arm binds no second name: the local keeps its
name and has a narrower type inside the arm, so there is no borrow to teach.
One rule of ownership was needed instead: a local whose type in an arm is of
variants that are not counted (a number, `undefined`) is read there as plain
bits, and its scope still releases the local itself.

A trusted `as` to a refined type goes away. The speed that the prototype
measured for trusted reads belongs to ways 1 and 2.

## Narrowing: one rule, on a mark

This section describes the local prototype. The owner was told of the choice
of an explicit mark and has not confirmed it.

A choice on a `bool` may carry the mark `told` (the eDSL writes it as
`when(c, a, b)`). Only then do its arms see what the condition tells of a
local; a plain `if` narrows nothing. One function,
`fjs/ir/check/narrowing`, reads a condition and answers the types that it
tells, where it holds and where it does not:

| The condition | Where it holds | Where it does not |
|---|---|---|
| the `kind` of a local is a variant | the local is of that variant | the variant is taken away, so `undefined \| number` is a number |
| the count of a local, by a function marked `counts` | exactly so many places | nothing |
| a place read by a function marked `reads`, then tested | the place is so; alternatives whose place is apart are dropped, which is how the tag of a tuple picks its alternative | nothing |
| a string is a given text, by a function marked `equals` | the text | nothing |
| `a` and then `b`, `a` or `b`, `not a`, a test bound by a `let` | followed through | followed through |

There is no meet of types: what a test tells is taken only where it is under
the type that the local already has. A kind test that can never hold makes
its arm dead, and the checker refuses a dead arm.

Why a mark and not every `if`: the lowering from the source keeps its own
types of the terms that it writes, and a checker that narrowed every `if`
saw narrower types than the lowering did, so arms that the lowering wrote in
good faith became dead. With the mark the two agree, since the lowering
writes `when` exactly where it lowered the arms in the narrowed scope
itself. It does so for `typeof x === 'number'` (a test of the kind, with no
string made), for a comparison with `undefined` and for `x ?? d`. Narrowing
on every `if` stays a possible later step.

Measured on the prototype: after `typeof x === 'number'`, `x + 1` is an
addition of floats with no test. Joined with the prototype of typed arrays,
an item of an array of numbers that was tested against `undefined` is a
number, and a typed copy of zlib's `decode` runs in 194 ms instead of 397 ms
through C (Node: about 20 ms). The time of a build did not change.

## Choice 3: the interface declares relations on signatures

A signature has marks already: `lends`, `mayFail`, `root`, and the name of
the parameter that the result is, as in
`signature([own('b', builder), own('v', any)], builder, 'b')`. It gains a
list of relations between its parameters and its result, each naming
parameters by name. The checker reads the relations and knows no function
by its name. A component that implements the interface owes the proof that
its bodies keep them, as it does for `kind` today.

Checked against the signatures on `main`:

- **No single maker.** An array is built by `begin_array`, `push` and `seal`
  over a linear `builder`. So the refinement gathers on the builder's type:
  `push` adds a place of the type of `v` to `b`, `push_all` adds the items of
  `a`, `seal` moves what `b` gathered to the result.
- **Several relations on one function.** `item(c, i)` reads an item of an
  array, a place of a tuple where `i` is a literal inside it, and later a
  field of an object, since `c` is a `container`. `kind` branches a `match`
  and takes part in the expansion of `refine`.
- **Tests.** The functions that `refine` expands into are marked as such: in
  the prototype `counts` (the length), `reads` (an item at an index) and
  `equals` (two strings), beside `begins`, `adds`, `addsAll` and `moves` of
  the builder. The
  lazy mark of an array in bits 61 to 63 of its header becomes one way to
  answer "all items are numbers". Another Containers may answer by a walk.
  The interface does not say how.

`lends` and `mayFail` stay separate marks, of ownership and of failure.

## Choice 4: named types from the start

A module has a table of named types, and a place may name one. Of 600
declared types with tuples, 143 are recursive, `Term` among them, and a
spelling with no names cannot write them. Names also keep a large union
compact, since a named place is not expanded. Alternatives are not kept in
names only: a `Result` that a function builds in two arms with no declared
type has no name to take, and its join must still keep the two apart.

## What this does not settle

- Relations between values (`d <= daysIn(m)`) and properties that need a
  walk (sortedness). Those are named facts, a design of their own. `Shape`
  only leaves room for them.
- A tuple as a product. That is a choice of the lowering, for which the
  refined type of the tuple is the ground.
- Where types come from: JSDoc, `types.ts`, inference.

## Order

1. `Refined` in `types.ts` and the algebra module. Built in the local
   prototype.
2. Relations in the interface in place of names in the checker. Built in the
   local prototype for the builder and the reads of Containers.
3. `refine` and the stage that expands it, in place of the trusted `as`.
   Built in the local prototype, with the narrowing rule; the table of named
   types is not in the checker yet, and a checking build has no walk of the
   whole value.
4. The prototypes of typed arrays and tuples move to `main` in this spelling.
   Not started: locally they were joined with the narrowing rule on their old
   base only.

Plain typed entries, of numbers and ranges, do not wait for any of it.
