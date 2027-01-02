# The four grounds, set beside what others do

**Status, 2026-12-31.** A comparison, asked for by the owner before going
on from [type-guarantees.md](./type-guarantees.md). It asks one question of
each system: how does it grade the evidence behind a statement, and how
does a statement move from trusted to tested to proven? It decides nothing.
The comparison of contract tools on our own examples (Dafny, Liquid
Haskell, F\*, Lean) was a separate piece of work and is not repeated here.

**How each source was read.** The documentation of SPARK, Dafny, Lean,
Liquid Haskell and F\* was read from the projects' own repositories on
2026-12-31; the files are named under [Sources](#sources). The research
papers could not be opened from the session (their hosts are not
reachable), so what is said of them rests on their abstracts and on search
summaries, and is marked *not read*.

## In short

1. **The ladder exists elsewhere, and in the same three steps.** Dafny has
   one statement in three spellings: `assume` (taken on its word), `expect`
   (assumed by the verifier and checked when the program runs) and `assert`
   (proven). Its manual describes the path the owner saw: assume now, come
   back and replace it with a proof. SPARK does the same per subprogram:
   one contract, either proven or exercised in tests.
2. **Everyone who is serious keeps a list, and a machine writes it.** Lean
   tracks the axioms behind every theorem (`#print axioms`), Dafny has
   `dafny audit`, F\* has `--report_assumes`, SPARK has a fixed list of
   assumptions and a justification with a reason. Our
   [trusted.md](./trusted.md) is such a list kept by hand. That is the main
   thing to take: the compiler should print it.
3. **Our rule "what may rest on what" is SPARK's rule for run-time
   checks**: a check may be suppressed only where its absence of failure
   was proven, and only while the assumptions of that proof are checked.
4. **Our "tested" ground is what gradual typing calls a shallow check**, and
   a checking build's walk is its deep check. That field's result is a
   warning for us: deep checks at every boundary are too dear to be the
   default, and types that are only erased, as in TypeScript, may justify
   no optimisation.
5. **Nothing found contradicts the four grounds.** Two things are ours
   alone: a failed test goes to the general body and the answer stays
   JavaScript's, where the others stop the program; and "sampled" as a
   ground with a name, where the others have it as practice.

For the open questions of type-guarantees.md: the sources support a mark on
the fact that travels with it (question 2), and support "no" on question 3.

## System by system

| System | How it grades | Matches | Differs | Take or avoid |
| --- | --- | --- | --- | --- |
| **Dafny** | `assume P` is believed and warned about; `assume {:axiom} P` is believed and acknowledged; `expect P` is assumed by the verifier and checked at run time, "for the test cases used at run-time"; `assert P` is proven. `dafny audit` lists every `{:axiom}`, `{:verify false}`, `assume`, and every `{:extern}` with a contract, and can compare the report with a stored one | trusted, tested and proven, as three spellings of one statement | `expect` halts the program; an `assume` without `{:axiom}` cannot be compiled | **take**: the audit that fails when the list changes; the difference between a forgotten and an acknowledged assumption |
| **SPARK** | Five assurance levels (stone to platinum) say *how much* is proven of a piece of code, from "valid SPARK" through "no run-time errors" to "full functional proof". A contract is proven or exercised in tests; the proof of a subprogram depends on its precondition, which is proven at the caller "or … checked dynamically during unit testing of the caller". Assumptions at the boundary are a fixed list, and special switches turn them into run-time checks. A check may be justified with a category and a reason | sampled as a real ground; the rule for removing checks; a list of assumptions; a reason for each exception | its levels grade the *property*, ours grade the *evidence*: the two are independent axes | **take**: targets per module on the second axis (types hold; no memory error; key contracts), when we get there. Its sentence on mixing: the combination is "as good as the level reached by testing alone" |
| **Lean 4** | A proof depends on axioms, and Lean "automatically tracks the axioms that each proof depends on so that they can be audited". `sorry` is an axiom (`sorryAx`) and shows in the list. A proof by native evaluation gets its own axiom, since it trusts the whole compiler and not only the kernel | the weakest premise, tracked through every use; a base that is named (kernel against compiler) | no tested ground: a proof assistant has no run time for it | **take**: tracking through uses, not only a mark where the statement is declared |
| **F\*** | `assume`, `admit`, `--lax` ("admit all verification conditions"), `--admit_smt_queries` ("unsafe!"); `--report_assumes warn\|error` reports "every use of an escape hatch". The solver itself is trusted | trusted, with a report | a global switch that turns proving off | **avoid** the global switch; **take** the report as an error in CI |
| **Liquid Haskell** | `{-@ assume f :: … @-}` gives a signature that is "Unchecked"; `ignore` skips a function; `lazy` assumes termination | trusted | no listing was found in the documentation read | **avoid** an unchecked signature that nothing lists: it is the trusted `as` of our prototypes |
| **Hybrid type checking** (Flanagan, 2006; *not read*) | The checker proves what it can, refuses what it can disprove, and puts a run-time cast where it can do neither | proven or tested, chosen by the checker for each place | a failed cast is an error | this is the IR's `refine` and the entry of two-entries.md |
| **Gradual typing and blame** (Siek and Taha; Wadler and Findler, 2009; *not read*) | Typed and untyped code meet at casts; when a cast fails, the less typed side is at fault | the JavaScript entry is that boundary | we do not blame, we fall back | the "gradual guarantee" (making a type less precise changes no answer) is our property 2, and is worth stating as a test |
| **Deep, shallow and erased types** (Greenman and Felleisen, 2018; *not read*) | Three meanings of a type at a boundary: check the whole value, check one level, check nothing. Each gives a weaker soundness than a fully typed program. Deep checks cost a median of 3.5 times and up to 73.6 times in one report on Typed Racket | deep is a checking build's walk, shallow is `refine`, erased is trust | they pick one meaning for a language; we use shallow in every build and deep only when checking | confirms the owner's choice of 2026-12-30 (walks only in a checking build) |
| **Gradual verification** (Bader, Aldrich, Tanter, 2018; *not read*) | A specification may be imprecise; the verifier assumes optimistically and inserts a run-time check for what it assumed | sampled turned into tested, by the tool | the check stays in the program for good | a later option for facts: where a fact is not proven, the compiler inserts its check |

## What it says about the open questions

**Question 2, where a sampled fact lives in the IR.** Dafny, SPARK and Lean
keep the statement where it is and change only its ground, and they follow
the ground through every use. This supports a mark that travels with the
fact, so that a fact can be raised a step with no rewrite, and speaks
against keeping sampled facts out of the IR. Lean adds the reason for the
rule on memory: an axiom may stand in a proof, but code that would have to
*run* it is refused. Ours is the same line: a sampled fact may stand in the
logic, and no generated code may need it to be true.

**Question 3, whether a checking build's walk makes a fact tested.** Dafny
says of `expect` that it checks "for the test cases used at run-time".
SPARK says that proof and test together reach the confidence of testing,
not of proof, and its proofs do not change with the switch that turns
assertions on. Both support the recommended answer: no, the ground of a
statement is the one that it has in the weaker build.

**Question 1, four grounds.** No system read here has more than these, and
most have three, with sampling as a practice beside them. Keeping
"sampled" as a named ground is our addition, and it is the one that
describes what our contracts are today.

## Proposals that follow

Not decided, and none is needed for stage 2.

1. **The list becomes the compiler's output.** A build prints its points of
   trust, each with its reason, and CI compares the print with the stored
   one, as `dafny audit --compare-report` does. trusted.md is then the
   reviewed copy and not the source.
2. **A reason is part of the syntax of trust.** No `assumed`, no relation
   on an interface and no cast without a reason string, as SPARK's
   justification has.
3. **The gradual guarantee as a proof of ours.** For each module that the
   stages are tried on: remove types one at a time, and the answers do not
   change.
4. **A second axis later.** SPARK's levels say how much is proven of a
   module. When several modules carry contracts, the same kind of target
   would let the owner say what each should reach.

## Sources

Read on 2026-12-31, from the projects' repositories:

- SPARK User's Guide: `docs/ug/en/usage_scenarios.rst` and
  `docs/ug/en/source/how_to_use_gnatprove_in_a_team.rst` in
  [AdaCore/spark2014](https://github.com/AdaCore/spark2014).
- Dafny Reference Manual: `docs/DafnyRef/Statements.md` (8.18, 8.19) and
  `docs/DafnyRef/UserGuide.md` (13.6.1.8) in
  [dafny-lang/dafny](https://github.com/dafny-lang/dafny).
- The Lean Language Reference: `Manual/Axioms.lean` in
  [leanprover/reference-manual](https://github.com/leanprover/reference-manual).
- Liquid Haskell: `docs/mkDocs/docs/specifications.md` and `options.md` in
  [ucsd-progsys/liquidhaskell](https://github.com/ucsd-progsys/liquidhaskell).
- F\*: the option texts in `src/basic/FStarC.Options.fst` of
  [FStarLang/FStar](https://github.com/FStarLang/FStar).

Not read, known from abstracts and search summaries:

- C. Flanagan, "Hybrid Type Checking", POPL 2006.
- P. Wadler, R. B. Findler, "Well-Typed Programs Can't Be Blamed", ESOP
  2009.
- B. Greenman, M. Felleisen, "A Spectrum of Type Soundness and
  Performance", ICFP 2018.
- C. Moy, P. C. Nguyễn and others, "Corpse Reviver: Sound and Efficient
  Gradual Typing via Contract Verification"
  ([arXiv 2007.12630](https://arxiv.org/abs/2007.12630)), for the cost
  figures.
- J. Bader, J. Aldrich, É. Tanter, "Gradual Program Verification", 2018,
  and the later work that a search for it returned
  ([arXiv 2210.02428](https://arxiv.org/abs/2210.02428)).
