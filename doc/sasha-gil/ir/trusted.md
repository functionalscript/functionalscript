# What is taken on trust

**Status, 2026-12-31.** An inventory, with a proposal for each point. It is
the companion of [type-guarantees.md](./type-guarantees.md), which says
what "proven", "tested", "sampled" and "trusted" mean here. `main` was read
at 7294ea5. The prototypes were read on the local branch `local/joined`
(typed arrays, tuples, facts in types, two entries, the contracts tool),
which is not in the repository. A point marked *read, not run* was found by
reading the code and was not shown by a failing example.

There are three lists: the base, which stays and is to be narrowed; what
`main` trusts and need not; and what only the prototypes trust, which must
be gone or stated before they move to `main`.

## The base

These are on `main`. Each stays trusted, because something has to be. What
can be asked of each is evidence and a way to make it smaller.

| # | Trusted | A mistake gives | Evidence today | How to narrow it |
| --- | --- | --- | --- | --- |
| B1 | The checker: its rules and their code ([`check`](../../../fjs/ir/check/module.f.js), `check/owned`) | anything | proofs with full coverage; the comparison rules have a written form and an executable model ([comparison-refinement.md](./comparison-refinement.md)) | write each new rule as a rule first, as that note does; stage 5 of the plan (Lean) |
| B2 | The emitters to WASM and to C | a wrong answer, or unsafe memory | proofs of the emitted text, both targets compared on a host, the compiler built through each; the engine validates a WASM module, and nothing validates C | later: check the emitted code against the module, target by target |
| B3 | What runs after the last `check`: `assume`, the copy of hooks, literals and the table of codes ([`pipeline`](../../../fjs/ir/pipeline/module.f.js)) | the same | their proofs; a checked build runs without `assume` | keep this list short; a new pass goes before `check` |
| B4 | The invariants behind `assumed` traps: a release build takes those tests away (35 places in `runtime` write one) | unsafe memory in a release build | the checked build traps at each, and CI runs it | prove an invariant where a module's own code keeps it; stage 5 |
| B5 | The runtime's modules where they read memory: that `kind` tells the variant, that a hook tells a reference from other bits, that each slot's owner is kept once, the mark `extractsCodeUnits`, the name `heap.alloc` for `counts: 'new'`, and the points that [declared-shapes.md](./declared-shapes.md) lists as trusted | unsafe memory, a leak | the counting hosts, the debug heap, the checked variants of Any and the Heap | steps 3 to 5 of declared-shapes.md; a proof for each relation that an interface declares (see P3) |
| B6 | The host: that its imports answer what the contract says ([host-contract.md](./host-contract.md)) | a wrong answer; unsafe memory for a reference | host proofs; a value from the host is copied in through the program's own builders | stays |
| B7 | That the lowering and L1 keep the meaning of the source: `from_fast`, D1, `records`, `inline`, the recovery of `for…of` | a wrong answer, never unsafe memory, since their output is checked | proofs against JavaScript, the compiler compiling itself to the same bytes | the stages of [formal-verification.md](./formal-verification.md) |
| B8 | The front end and the tools under us: the parser, Node, V8, clang | anything | outside this note | outside this note |

Two things are not statements at all, so nothing is trusted about them: the
checker does not say that a function ends, and `fails: false` does not
count a `misuse` trap.

## On `main`, and need not be

| # | Trusted | Why it matters | How it goes |
| --- | --- | --- | --- |
| M1 | A program's export that the table of signatures types has no entry: the host is trusted to pass values of the declared types and ranges (*read, not run*) | a range that JavaScript breaks is a false statement inside the body | the JavaScript entry of [two-entries.md](./two-entries.md), which tests them |

`main` trusts no source type. The compiler does not read JSDoc, the checker
derives nothing from what `item` answers beyond its signature, and no rule
of the checker is tied to a function's name, except the one in B5.

## In the prototypes only

| # | Trusted | Why it matters | How it goes | Whose |
| --- | --- | --- | --- | --- |
| P1 | `as` of an array to a tuple type is accepted with no test (`check/module.f.js`, "TRUSTED here"); the test is written by hand before it | `place` reads with its bounds test under an `assumed` trap, so a wrong hand-written test is a read past the end in a release build | `refine` (choice 2 of refined-types.md) | IR architecture thread |
| P2 | Rules by a function's name: `item`, `place`, `as_numbers`, `array_push`, `array_append`, `array_begin_typed`, `array_seal`, also for any name that ends so | another module's function of that name gets the rule | relations on signatures (choice 3); built locally, not yet joined with the other prototypes | IR architecture thread |
| P3 | That a component's bodies keep the relations that its interface declares: what `push` adds is what `item` reads | this is what "proven by how it was built" rests on | it joins the base as part of B5; each component owes a proof per relation | whoever lands relations |
| P4 | The array's mark, bits 61 to 63 of the header: that the walk is right, that nothing else writes those bits, and that an array never changes | "all items are numbers" is tested by this one read | part of B5; it was seen right on 26 arrays, and `as_numbers` itself tests the mark and traps | typed arrays |
| P5 | The verdict of the contracts tool: it proves a call above `tsc`, whose types have known holes (casts, `any`, two orders of one type read as the same), and by promises and laws that were only checked by running | the lowering sends such a call to the typed body with no check of the contract | stage 3: facts in IR types, and the IR checker checks each call. Until then it may carry logic only, which holds today because the IR knows no facts | stage 3 |
| P6 | The names `f$typed`, `f$any`, `f$fact`, `f$requires`: a call that names `f$typed` is read as proven (*read, not run*; the prototypes' thread confirms that nothing refuses it) | a source may spell such a name, and then the contract is skipped; the kinds of the arguments and an array's mark are still tested at the call | the compiler makes the entries and marks them in the module, not by a name | prototypes thread |
| P7 | In a normal build the JavaScript entry does not check a walking condition or a fact held in a type | by design (owner, 2026-12-30): the cost | stays, as "trusted in a normal build"; the rule that only logic may rest on it needs a check (finding 1 of type-guarantees.md) | stage 3 |
| P8 | The entry of a product parameter checks one level and does not compare the text of a string place | the typed body's parameter says `"ok"`, and nothing tested it for a JavaScript caller | compare the text at the entry, which is what `refine` does | tuples |
| P9 | A tuple held as a product is the same value: nobody can observe its identity | the specification lets values of equal content made separately be one object ([object identity](../../../spec/principles/identity/README.md)); it does not let one value compare unequal to itself, as a product written out as an array twice would | settle that case in the specification, or write a product out once; until then a product may stand only where the tuple does not leave the code that the compiler sees | 1.0 scope |

Looked at, and no trust found: a typed body made from JSDoc (the body is
checked at the declared types, and the entry tests them), a program's own
call into a typed body (an argument passes untested only where the checker
proved its type), `array_seal_marked` (the checker compares the mark with
what was pushed), and the number path of an operator.

## Keeping the list true

- A change that adds a point of trust adds a row here in the same pull
  request, with its reason and the way it goes.
- A point of trust that is found and is not here is a defect, and so is a
  row with no reason.
- A row leaves when a proof that fails without the fix is merged.
