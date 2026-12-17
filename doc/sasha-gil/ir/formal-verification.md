# Formal verification: the FJS-to-WASM compiler and FJS programs

Investigation, 2026-12-17. Nothing here is decided; the decisions are at
the [end](#decisions-for-the-owner), and the
[recommendations](#recommendations) are gathered after the short answer. Source snapshot: main `7dc520fc`.

The questions (Sasha, 2026-12-17): the compiler-through-WASM runs keep
refusing valid FJS because of ad hoc decisions in the WASM backend. How
hard would it be to formalize the semantics of FJS and of the IR, and
then verify the compiler formally? Is there a formal semantics of WASM?
Then: [how could annotated FJS programs be verified](#verifying-annotated-fjs-programs),
with F* as inspiration, and [F* as a tool](#f-as-a-tool) with
interop between FJS and an F* subset.

## Short answer

1. **WASM is the best-formalized part of the stack.** Its specification
   has been written in formal notation since 1.0, it is mechanized in
   Isabelle/HOL and in Rocq (Coq), there is a verified interpreter used as
   a fuzzing oracle for Wasmtime, a separation logic over it, and since
   2025 the official spec is generated from SpecTec, which also emits Rocq
   definitions. We would never write our own WASM semantics.
2. **A CompCert- or CakeML-style proof of FJS → IR → WASM is years of
   work**, and most of the cost is not WASM but FJS (a JavaScript subset
   with IEEE and fdlibm numbers, UTF-16 strings, key order,
   `toPropertyKey`, bigints, exceptions, identity rules) and the IR's heap,
   ownership and runtime modules. Rough order: 3 to 6 person-years by
   specialists, and every change of the compiler afterwards also changes
   proofs. While the IR and the lowering are still being designed, that
   cost is paid many times.
3. **A full correctness proof would not fix the refusals.** A verified
   compiler proves *soundness*: if it accepts a program, the output means
   the same. A compiler that refuses everything is trivially sound, and
   our [principles](../../../spec/principles/README.md) already allow it:
   "missing support may be refused". The refusals Sasha sees are a
   failure of **completeness** (totality on a declared fragment), which
   CompCert-style proofs do not address. Completeness is mostly an
   *architecture* property: every construct needs a lowering that always
   applies, and specializations must fall back instead of refusing.
4. **Recommended:** a staged path whose first stages are cheap and attack
   completeness directly: a written fragment that the compiler must
   accept, a refusal inventory, declarative lowering rules with a generic
   rule per construct, an executable IR reference interpreter for
   three-way differential testing, and translation validation. Mechanized
   proofs (IR type and ownership soundness first) come later, and only for
   parts that have stopped moving.
5. **Verifying FJS programs is much more within reach than verifying the
   compiler.** FJS is pure and immutable, the setting of ACL2, Stainless
   and Liquid Haskell. Bend 2 shows the workflow: laws people own,
   proofs AI assistants write, a gate in CI. Specs written as FJS functions in JSDoc can be run
   as contracts at once, and later proved by translation to Lean 4 (or
   Why3/Dafny) or by our own SMT-based verifier. A pilot costs months,
   not years.

## Recommendations

Claude's recommendations, 2026-12-17, gathered in one place. The
sections below give the reasons; nothing here is decided until the
owner answers the [decisions](#decisions-for-the-owner).

### Two tracks, one shared piece

1. **The compiler: completeness first, proofs later.** The refusals are
   a completeness problem, so fix the architecture, not the proofs:
   every construct gets a generic lowering through `any` and L1 that
   always applies, and every specialization falls back to it instead of
   refusing (F2). Then write the lowering as rules and check totality
   rule by rule. Mechanized proofs wait until the IR core stops moving.

   Review (ChatGPT, 2026-12-17, supports F1–F3 and the fallback
   direction) sharpens this into three rules:
   - **Soundness and completeness are separate claims.** Soundness: an
     accepted program means the same. Completeness: every program of F
     is accepted. Each refusal and each fix says which one it is about.
   - **The generic lowering is the correctness baseline.** It is the
     reference that soundness is argued against. A specialization (a
     float, a record frame, an inlined call) is a *semantic refinement*
     of the generic lowering, justified on its own: a stated side
     condition and an argument, or a differential witness, that under
     it the result equals the generic one.
   - **A fallback must not move the refusal into L1.** An L1 body that
     throws "unsupported" at run time is a refusal that arrives later.
     The generic path counts only where it computes the JavaScript
     answer for every input of F.
2. **FJS programs: verify annotated code, the way Bend 2 organizes it.**
   Specs are FJS functions in JSDoc tags; laws are owned by people,
   proofs are written by assistants, one command gates CI (P1, P4).
   Start with the specs as runtime contracts and property tests (P2),
   then a pilot proof in Lean 4 (P3).
3. **The shared piece is a written semantics of the FJS core** (E2). The
   value model that proves an FJS program is the same model that will
   state the lowering's soundness, so build it once, executable first.

### Order of work

| # | Step | Track | Size | Why now |
| --- | --- | --- | --- | --- |
| 1 | Refusal inventory: every refusal site in `from_fast` and `check`, classed as outside F / not built / conservative guard, with a witness (E1) | compiler | 1–2 weeks | tells which refusals are design debt; unblocks the compiler runs |
| 2 | The generic-fallback rule as a `todo/`, with the list of specializations that refuse today (F2) | compiler | days | turns each future refusal into a fallback, not a stop |
| 3 | Runtime contracts and spec-driven property tests from JSDoc annotations (P-A) | programs | 2–4 weeks | cheap, finds bugs at once, fixes the annotation format by use |
| 4 | Fragment F and the FJS core semantics, executable (E2), with the self-hosted compiler's own code as the first measure of F (F1 B) | shared | 1–2 months | the base of both tracks |
| 5 | IR reference interpreter in FJS and three-way differential testing: JS, IR interpreter, WASM (E3, E5) | compiler | 1–2 months | locates a wrong answer in lowering or in emission |
| 6 | Lean 4 pilot with the laws/proofs split and a CI gate: a NaN box encode/decode pair and one `fjs/types` container (P-B, P4) | programs | 1–2 months | measures annotation burden and automation before any bigger choice |
| 7 | Lowering as rules, `from_fast` restructured to follow them, one construct per PR (E4) | compiler | 2–4 months | the lasting fix for refusals |
| 8 | Decide the long-run verifier (Lean, Why3/Dafny, our own VC generator, or a Bend-style kernel) from the pilot | programs | — | with evidence, not by taste |
| 9 | Mechanized IR meta-theory (E7) when the IR core is stable; the emitter and runtime proofs (E8, E9) only if bugs justify them | compiler | months to years | last, because it is the most expensive to keep up |

### Recommended answers to the decisions

| Decision | Recommendation |
| --- | --- |
| F1 Fragment the compiler promises | B now (what the self-hosted compiler uses, measured), A (all of FJS) as the goal |
| F2 Generic-fallback rule | yes, with the generic lowering as the correctness baseline and specializations as refinements (ChatGPT's review agrees) |
| F3 Mechanized compiler proofs now | no; E7 in Rocq after the lowering is written as rules |
| P1 Annotation format | JSDoc tags whose arguments are FJS spec functions |
| P2 Contracts and property tests first | yes |
| P3 Prover for the pilot | Lean 4 |
| P4 Laws/proofs split and a CI gate | yes, from the pilot on |
| F4 F* as a tool | not now; an F*-to-FJS printer (X3) only if a concrete need appears |

### What not to do

- Do not start a CompCert-scale proof of the whole pipeline: it would
  not remove a single refusal, and every compiler change would cost a
  proof change while the IR is still being designed.
- Do not take a second language in (F*, Bend) as the way to verify FJS:
  take their ideas (refinements, erasure, quantities, laws and proofs as
  a gate) and keep FJS plain JavaScript.
- Do not add a solver or prover to CI before the pilot shows it pays,
  and not without approval (AGENTS.md §6).

## Why the backend refuses valid code

These refusals stopped the compiler-through-WASM runs of 2026-12-16/17;
each was a specialization that had no fallback. The last column names
the pull request that handles it, where one exists:

| Refusal | Cause | What a total design would do | Handled by |
| --- | --- | --- | --- |
| `#f3307` structEq frame stack of three record shapes in a loop parameter of `any` | a record kept as a literal (a frame) where `any` was needed | box the record as its object (generic rule); keep frames only where a check proves no `any` use | open |
| `#f5353` record literal through an inlined call, non-pure argument | identity guard on a temporary that is read once | generic: materialize the object; the identity question belongs to the [execution model](../../../fjs/edag/execution-models.md), not to a guard in the lowering | open |
| `#f4434` number key `{ 0: '0', ... }` | WASM object builder kept literal order, JS puts index keys first | one semantics of key order in the runtime | [#4726](https://github.com/functionalscript/functionalscript/pull/4726) |
| `#f4411` computed key | form not yet lowered | `toPropertyKey` then the generic object builder | [#4723](https://github.com/functionalscript/functionalscript/pull/4723) |
| `#f3338` `**` | operator not in the slice | L1 body of the operator | [#4711](https://github.com/functionalscript/functionalscript/pull/4711) (merged) |
| `#h78` takes 5 arguments, not 4; `#h78` loop param is bool, not any | arity and representation mismatches between specialized paths | one calling convention for the generic path; representation changes only by explicit coercion rules | [#4720](https://github.com/functionalscript/functionalscript/pull/4720) (arity), [#4724](https://github.com/functionalscript/functionalscript/pull/4724) (bool loop parameter) |

At `7dc520fc`, `fjs/ir/from_fast/module.f.js` (129 KB) has 65
occurrences of `refuse`, `refused` or `refuses` (code and comments) and
`fjs/ir/check/module.f.js` (127 KB) 12. The lowering is a set of special cases written in code. What it
promises is nowhere stated as rules, so a refusal cannot be classified
as "outside the language", "not built yet" or "a guard too conservative"
without reading the code that raised it.

This is the problem formalization helps with most, and cheaply: once the
lowering is a list of rules, *totality* (some rule applies to every
well-formed term of the fragment) can be checked rule by rule, on paper
first and later mechanically.

## What exists

### WebAssembly

| Work | What it is | Use to us |
| --- | --- | --- |
| The spec itself (Haas et al., PLDI 2017) | WASM's validation and execution are defined in formal notation in the official spec since 1.0 | the reference for any WASM-level argument |
| WasmCert-Isabelle (Watt, CPP 2018) and WasmCert-Coq (Watt et al., FM 2021, "Two mechanisations of WebAssembly 1.0") | full mechanizations of Wasm 1.0 with type soundness | the semantics a proof would target |
| WasmCert-Coq for Wasm 2.0 (Rao et al., TOPLAS/thesis 2025) | Wasm 2.0 in Rocq, with a "progressful" interpreter certified by dependent types, extracted and fully conformant; found errors in the spec | our baseline is WASM 2.0, so this is the version we would target |
| WasmRef-Isabelle (Watt et al., PLDI 2023) | a verified monadic interpreter, adopted as a fuzzing oracle for Wasmtime | an oracle for running our output in differential tests, without trusting V8 |
| Iris-Wasm (Rao, Georges et al., PLDI 2023) | higher-order separation logic for Wasm in Rocq/Iris | the natural tool for proving the runtime modules (Heap, Containers) correct at the WASM level |
| KWasm (Runtime Verification) | an executable semantics of Wasm in the K framework | symbolic execution; less relevant than the Rocq line |
| SpecTec (Youn et al., PLDI 2024; adopted by the Wasm CG, announced 2025-03-27) | a DSL in which the Wasm 3.0 spec is written; generates the spec document, an interpreter and Rocq definitions | the future-proof source of a mechanized semantics; its Rocq backend has type soundness for 1.0 and 2.0, the full 3.0 is in progress |

I found no mature Lean 4 mechanization of WASM (December 2026). The
SpecTec papers list Lean among planned backends.

### Verified compilers

| Work | Prover | Scope | Relevance |
| --- | --- | --- | --- |
| CompCert (Leroy, 2006 onward) | Rocq | C → assembly, about ten passes; some passes (register allocation) are unverified but checked by a verified *validator* | the model of "verified pipeline + validators"; Csmith (Yang et al., PLDI 2011) found no wrong-code bugs in its verified parts |
| CakeML (Kumar et al., POPL 2014; Tan et al., JFP 2019) | HOL4 | an ML to five machine targets, with a verified GC and bignums, bootstrapped | shows the full cost: a decade, many people |
| CertiCoq-Wasm (Meier, Pichon-Pharabod, Spitters, CPP 2025) | Rocq | CertiCoq's ANF λ-calculus → Wasm, proved against WasmCert-Coq | **the closest analogue to our IR → WASM step**: a functional source, a Wasm target, a mechanized spec to target |

### JavaScript semantics

| Work | What it is | Relevance |
| --- | --- | --- |
| λJS (Guha, Saftoiu, Krishnamurthi, ECOOP 2010) | JS desugared to a small core calculus, tested against engines | the method we would use: FJS is already normalized (FAST, EDAG), so a core calculus is close at hand |
| JSCert / JSRef (Bodin et al., POPL 2014) | ES5 in Coq, about 900 inductive rules, with a reference interpreter proved correct and tested on test262 | scale warning: ES5 alone strained Coq; inversion was impractical |
| JSExplain and skeletal semantics (Charguéraud, Schmitt, Wood et al.) | an executable, readable form of the spec to make JSCert maintainable | supports writing our semantics as an *executable interpreter* first |
| KJS (Park, Ștefănescu, Roșu, PLDI 2015) | ES5.1 in K, passes the 2,782 core test262 tests, symbolically executable | another executable route; does not give proofs about a compiler |

FJS needs only a fraction of ES: no mutation, no prototypes beyond the
whitelisted members, no `this`, no getters. But the parts it keeps are
the expensive ones in JSCert too: numbers (IEEE 754, fdlibm functions
such as `log2`, `**`), strings as UTF-16, own-key order with array
indexes first, `toPropertyKey`, bigints, exceptions and identity
(`Object.is` and the [identity contract](../../../fjs/edag/execution-models.md)).

### Translation validation

Instead of proving the compiler, check each compilation (Pnueli et al.,
1998; Necula, PLDI 2000). CompCert verifies its validators once and keeps
the passes unverified. Alive2 (Lopes et al., PLDI 2021) checks LLVM
pass refinement with SMT, bounded on loops, and found 47 new bugs in
LLVM's unit tests. Our checker already is a validator for types and
ownership: every module that the passes write is re-checked.

## Mapping to our stack

```
FJS source ─ parse/normalize ─▶ FAST ─ from_fast ─▶ IR(plain) ─ lifetime ─▶ IR(owned)
   ─ records / inline ─▶ IR(owned) ─ wasm emitter ─▶ WASM module
                                     + runtime modules in IR (Any, String, BigInt, Containers, Functions, Heap)
                                     + L1 (JS operators in FJS) + JS host contract (10 imports)
```

| Layer | Semantics today | What a formal version needs | Already have |
| --- | --- | --- | --- |
| FJS | ECMAScript restricted by [spec/](../../../spec/README.md) (222 notes, ~1 MB) and the principles; "same observable result as JS" | a core calculus with an executable definitional interpreter, and the fragment F that the compiler promises to accept | JS engines as oracle; FJS interpreters (EDAG executors); the L1 parity table |
| normalized FAST | the output of normalization | the same core calculus; normalization's correctness is a separate (smaller) question | `fjs/js/ast` passes with proofs |
| IR, plain and owned | [definition.md](./definition.md), [type-system.md](./type-system.md), the checker | a typed small-step or big-step semantics over abstract L0 values; ownership as a resource discipline; effects and throws | the checker (typing), the owned check (linearity), the L0 view in FJS (an executable abstract semantics of the L0 interfaces) |
| runtime modules | heap.md, containers.md, functions.md, host-contract.md | each module refines its L0 interface: the concrete NaN box and heap simulate the abstract value | proofs per module; [nanbox-formal.md](./nanbox-formal.md) |
| WASM | the official spec | none to write: WasmCert-Coq or SpecTec's Rocq output | V8 and other engines; WasmRef as an oracle |

Correctness then splits into four statements, each usable without the
others:

1. **Totality of lowering on F:** for every program P in F, `lower(P)`
   is defined and the checker accepts it.
2. **Soundness of lowering:** `run_IR(lower(P)) ≈ run_FJS(P)`, where `≈`
   is the principles' observable equality with their declared exceptions
   (identity contract, function text, resource limits).
3. **Soundness of IR passes and emission:** each IR-to-IR pass preserves
   `run_IR`; `run_WASM(emit(M)) ≈ run_IR(M)` given runtime modules that
   implement the L0 interfaces.
4. **Runtime refinement:** each runtime module written in the IR refines
   its L0 interface (Any over the NaN box, Heap, Containers, ...).

Statement 1 is the one that stops the compiler runs today. It needs no
proof assistant to make progress.

## Effort estimates

Person-months of focused work, for someone who knows both the stack and
the method. AI-assisted work changes the constant, not the order of
magnitude: proofs need many review rounds by Sasha. The ranges are
judgments by analogy with the published projects, not measurements.

| Item | Form | Estimate | Notes |
| --- | --- | --- | --- |
| E1 Refusal inventory: classify every refusal site as outside F / not built / conservative guard | doc + table | 1–2 weeks | immediate payoff |
| E2 Fragment F: the FJS core grammar and its semantics, each construct citing ES sections and spec/ notes | paper, executable | 1–2 months | mostly already in spec/; needs one place and a core calculus |
| E3 IR reference interpreter in FJS, over the L0 view (abstract values) | code | 3–6 weeks | gives three-way testing: JS vs IR interpreter vs WASM, so a wrong answer is located in lowering or in emission |
| E4 Lowering as declarative rules (typing + representation judgment), with a generic rule per construct; specializations as optional rules with checkable side conditions | paper, then code restructuring | 2–4 months | the main fix for refusals; totality checked per rule |
| E5 Differential testing at scale: random whole-program generators in FJS (`fjs/ir/from_fast/random/todo/generators-in-fjs.md`), the compiler compiling itself, WasmRef as a second oracle | code | 1–2 months | extends the existing seeded random comparison |
| E6 Per-pass translation validators (lifetime, records, inline), bounded/symbolic | code | 1–3 months per pass | cheaper than proofs; similar to CompCert's validators |
| E7 Mechanized IR semantics + type soundness + ownership soundness (no leak, no double free, no use after release) | Rocq or Lean | 4–8 months | stable core only; best first mechanized target |
| E8 Mechanized emitter correctness against WasmCert-Coq | Rocq | 1–2 person-years | CertiCoq-Wasm is the template; our runtime calls and heap make it larger |
| E9 Mechanized runtime refinement (NaN box, Heap, Containers) | Rocq + Iris-Wasm | 1–2 person-years | separation logic needed |
| E10 Mechanized FJS core semantics + lowering soundness | Rocq or Lean | 2–3 person-years | numbers, strings, key order, bigints, exceptions; JSCert shows the scale |

Full end to end (E7–E10) is about 3–6 person-years. There is one more
gap that the published projects avoid: CompCert and CakeML are written
*inside* their provers and extracted. Our compiler is written in FJS. A
proof would be about a model of `from_fast`, linked to the real code only
by testing, unless the prover gets a semantics of FJS itself (another E10)
or the compiler is rewritten in the prover. That does not rule out
self-hosting: CakeML synthesizes its compiler from the HOL definition
and then compiles it with itself. It conflicts with keeping the
authored compiler in FJS, unless FJS code is generated from the
prover's definitions and is no longer edited by hand.

## Choice of prover, if we get there

| | Rocq (Coq) | Lean 4 | Isabelle/HOL |
| --- | --- | --- | --- |
| WASM semantics | WasmCert-Coq (2.0), SpecTec output, Iris-Wasm | none mature found | WasmCert-Isabelle, WasmRef |
| Compiler precedent | CompCert, CertiCoq-Wasm | Lean's own IR is unverified; growing use for semantics | CakeML is HOL4, not Isabelle |
| As a programming language | extraction to OCaml | a good programming language; could host an executable semantics directly | code generation to ML/Haskell |

Recommendation: **Rocq** if the goal includes the emitter (E8) or the
runtime (E9), because the WASM semantics, Iris-Wasm and the closest
analogue are all there. Lean 4 only if we stop at IR meta-theory (E7).

## Recommended path

**Stage A, now (weeks): make completeness explicit.**
- E1 refusal inventory. Each refusal names its class. A conservative
  guard gets a witness program and a todo; "outside F" refusals must
  match the fragment.
- Adopt one rule for the backend: *every construct of F has a generic
  lowering through `any` and L1 that always applies; a specialized
  representation (f64, bool, record frame, inlined call, loop
  parameter type) is an optimization with a side condition, and when the
  condition fails the lowering falls back, never refuses.* This is how
  CompCert's optional passes behave (a failed validation keeps the
  unoptimized code).

**Stage B (1–3 months): reference semantics, executable.**
- E2 the fragment F and its core calculus, written like λJS, with the
  existing FJS interpreters and JS engines as its oracles.
- E3 an IR reference interpreter in FJS over the L0 view, and three-way
  differential testing (E5). A failing case then says which side is wrong.

**Stage C (2–4 months): lowering as rules.**
- E4 write the lowering as a typing-and-representation judgment
  `Γ ⊢ e ⇝ t : τ`, one generic rule per construct plus optional
  specialized rules. Check totality rule by rule. Restructure
  `from_fast` to follow the rules, one construct at a time, stacked PRs.

**Stage D (ongoing): validation.** The checker stays the typing
validator; add bounded semantic validators for the IR passes (E6) where
bugs appear; add WasmRef as an oracle.

**Stage E (later, optional): mechanization.** Start with E7 in Rocq when
the IR core stops changing. Then decide on E8/E9 by what bugs remain.

Stages A–C attack the refusals directly; D and E reduce wrong answers,
which the runs have not been the main problem so far.

## Concrete first steps

1. A note `doc/sasha-gil/ir/refusals.md`: the table of every refusal
   site in `from_fast` and `check`, with class, witness and rule (E1).
2. A todo with the generic-fallback rule and the list of
   specializations that refuse today instead of falling back.
3. A design note for the IR reference interpreter (E3): abstract values
   via the L0 view, which IR forms it evaluates first, how it plugs into
   `random/`.

Each is a small docs or code PR; none touches the compiler-through-WASM
branches.

## Verifying annotated FJS programs

Second follow-up (Sasha, 2026-12-17): F* itself is not the goal; it is
an inspiration for formally verifying FJS programs that are properly
annotated for it. What else is worth considering in that direction?

### What FJS already gives

FJS is close to the languages where program verification works best.
Values are immutable, there are no side effects, no `this`, no
prototypes, no `try`/`catch`. A function is a mathematical function up
to four things: exceptions (`throw`), nontermination (recursion and
`while`), identity (`Object.is` on objects) and dynamic types. Local
`let` reassigned in a loop is the only mutation, and it is local, so a
loop is a tail-recursive function with an invariant. This is the
setting of ACL2 (an applicative Lisp subset that is its own logic),
Stainless (Pure Scala), Liquid Haskell and Imandra, not the much harder
setting of JavaScript verifiers such as JaVerT or Gillian-JS, which must
model a mutable heap and prototypes.

The repository already has a first layer: JSDoc `@type` annotations
(about 20,000 of them) and `types.ts` checked by `tsc`. Verification adds
a second layer on top of it.

The hard parts are specific: `+` and comparisons are overloaded over
kinds, numbers are IEEE doubles (SMT has a floating-point theory, but it
is slow; most code needs "this `number` is an integer in a range", which
is a refinement), strings are UTF-16 code units, own-key order, bigints
(easy for SMT as integers), and termination.

### Lessons from F* and its relatives

| Idea | From | For FJS |
| --- | --- | --- |
| Refinement types: `x: int{x >= 0}`, checked by an SMT solver | F*, Liquid Haskell, Refined TypeScript (Vekris, Cosman, Jhala, PLDI 2016), Flux | refinements on the types we already write in JSDoc and `types.ts` |
| Pre/postconditions and termination measures (`requires`, `ensures`, `decreases`) | Dafny, Stainless, Why3, Verus | annotations per exported function and per loop |
| Specifications are ordinary pure code, and executable | ACL2, Stainless, Liquid Haskell's reflection, esverify (JS, `requires`/`ensures` as calls, SMT) | a spec is an FJS function: the verifier reads it as logic, a debug build runs it as a contract, property tests use it as an oracle |
| Lemmas are total functions that return a proof | F*, Liquid Haskell, Lean | a lemma is an FJS function returning `true`, with a spec; erased from release builds |
| Effects as indexed monads (Dijkstra monads) | F*, JS* (Swamy et al., PLDI 2013, which verified JS by translation into F*) | later, for `fjs/effects` programs |
| Erasure: ghost code exists only for proofs | F*, Dafny, Verus | ghost functions and fields marked in JSDoc, removed by the compiler |
| Bit-vector decision procedures | Z3, cvc5, Lean's `bv_decide` | NaN box encodings, `fjs/crypto` (sha2, secp), bit sets: fully automatic proofs |

### Bend 2: laws and proofs as a gate for AI-written code

Bend 2 (bendlang/bend, by Victor Taelin and the Higher Order Company,
Apache 2.0; read at its main of 2026-12-16) is a new language, unrelated
in design to Bend 1 and its interaction-combinator runtime HVM2. It is
the closest existing system to what this section asks for, and its
workflow fits how this repository is already developed, by AI
assistants under human review.

- **Laws and proofs in separate files.** `LAWS.bend` states the rules
  that the program must never break (`law sorted: for xs ... {...}`):
  the human writes or approves them, and the AI does not touch them.
  `PROOF.bend` proves each law with a definition of the same name: the
  AI writes it together with the code. `bend PROOF.bend` is the gate
  before a commit. Their phrase is "`LAWS.bend` is `AGENTS.md` backed by
  proof".
- **Proofs are ordinary definitions.** A dependent type theory (BendTT)
  where a theorem is a type and a proof is a terminating function; no
  SMT, no tactics, no proof search. The checker is fast (under a second
  where other provers take minutes, by their benchmarks).
- **A small proven kernel.** The kernel, with its consistency argument,
  is `bend2/bendtt.lean` (169 KB, 227 theorems); `--verdict` runs that
  kernel. The compiler around it (about 450 KB of TypeScript, by their
  account 99% AI-written) is not proven, and neither is the translation
  into the kernel. They state the trust boundary plainly: laws are
  proven about Bend's semantics, and backends (C, CUDA, Metal,
  JavaScript) may still differ, for example in F32 NaN.
- **Quantities: erased, affine and data.** Every binder says whether a
  value is erased (types and proofs), used at most once, or plain data.
  Erasure is F*'s ghost code; affinity is close to our IR's ownership,
  and it is also what makes Bend's compiled code fast and parallel.
- **Termination by structure.** A recursive call must be on smaller
  arguments; `@unsafe` turns the check off and the proof report then
  names every unchecked definition.
- **Limits that mirror ours.** Numbers are Nat, U32 and F32, and F32 is
  axiomatic: nothing about floating point can be proven. FJS's `number`
  meets the same wall; integer refinements are the way around it.

What to take:

1. **The workflow, whatever the prover.** A laws file per module (or
   project) that people own, proofs that assistants write, and one gate
   command in CI. With FJS it could be `LAWS.f.js` of spec functions and
   proofs in the prover the pilot picks. This is the strongest idea here
   for us, and it needs no new technology.
2. **A small trusted kernel, the rest checked by it.** If we ever build
   our own verifier (P-D or P-F), the part that must be right is the
   kernel; the translation into it is tested, as Bend does.
3. **Quantities as one mechanism** for erased specs, owned values and
   plain data, shared with the IR's ownership.

What not to take: Bend's language itself. FJS is a JavaScript subset;
dependent types and proof terms do not fit JS syntax or `tsc` types, so
a Bend-like FJS would need a type theory over FJS terms of its own.

### What an annotation could look like

Only as an illustration; the syntax is a decision (P1 below). The rule
that every `.f.js` is plain JavaScript stays: annotations live in JSDoc,
and specifications are FJS functions.

```js
/** @type {(a: readonly number[]) => boolean} */
const isSorted = a => ...

/**
 * @type {(a: readonly number[]) => readonly number[]}
 * @ensures {(a, r) => isSorted(r) && r.length === a.length}
 * @decreases {a => a.length}
 */
export const sort = a => ...
```

A postcondition is a function of the arguments and the result; a
precondition (`@requires`) of the arguments; a measure (`@decreases`)
maps the arguments to a natural number or bigint that each recursive
call makes smaller. A loop gets `@invariant` and `@decreases` over its
`let` variables. `@requires` on a refinement of a type, such as an
integer `number` in a range, can be a named type in `types.ts` with its
predicate.

### Options for the verifier

| Option | How | Strengths | Weaknesses | Estimate (first useful version) |
| --- | --- | --- | --- | --- |
| P-A Runtime contracts and property tests | a debug build checks `@requires`/`@ensures` at calls; specs drive generated tests | days to build, finds real bugs, uses the same annotations as every option below | not a proof | 2–4 weeks |
| P-B Translation to Lean 4 | typed subset of normalized FAST → Lean `def`s over a `JsValue` model (or Lean types where the JSDoc type is precise); proofs in Lean with `omega`, `simp`, `grind`, `bv_decide` | a programming language and prover in one; strong automation and libraries; good tooling for machine-assisted proofs | proofs live in separate `.lean` files; interactive | 2–4 months |
| P-C Translation to Why3 or Dafny | the same subset → WhyML (several SMT provers) or Dafny | automatic for most first-order specs; mature | another language's semantics in between; Dafny's own compilers are not used | 2–4 months |
| P-D Our own verifier: verification conditions to SMT-LIB | written in FJS over normalized FAST, the way Stainless and esverify work: unfold functions, generate VCs, call Z3 or cvc5 | annotations and errors in FJS terms; no second language; the checker can share code with `fjs/ir/check` | the most work; a solver is an external tool | 6–12 months |
| P-E Liquid types for FJS | refinement inference over the JSDoc types (Liquid Haskell, Refined TypeScript) | least annotation burden: invariants are inferred | research-grade; dynamic kinds complicate it | 9–18 months |
| P-F Bend-style kernel | our own small type theory over FJS terms (quantities, laws as types, proofs as FJS functions), its kernel formalized in Lean as Bend's is | proofs in FJS itself; one mechanism with the IR's ownership | designing a type theory; no automation unless added | 12–24 months |

The translation options (B, C) and the compiler share one need: a
written semantics of the FJS core (E2 above). The model of `JsValue`
and of L1's operators in the prover *is* that semantics, so the two
efforts feed each other: the same model that proves an FJS program can
later state the lowering's soundness.

### Where it would pay off first in this repository

- The NaN box and other bit layouts (`fjs/ir/l0`, runtime modules in
  the IR, `nanbox-formal.md`): bit-vector properties, fully automatic.
- `fjs/types/bigint`, `fjs/crypto` (sha2, secp): arithmetic identities
  and bit operations; HACL* shows this class is tractable.
- `fjs/types` containers (btree, list, map): classic functional
  verification (sorted, balanced, size), Stainless-style.
- L1 operators against the ECMAScript spec, and the rules of
  `from_fast`: the most valuable and the hardest, as they need the full
  value model.

### Trust

A proof holds for the FJS semantics. On WASM it also needs our
compiler to preserve meaning, which is what the compiler part of this
note is about; on a JS engine it needs the engine. The specs themselves
are trusted: a wrong spec proves the wrong thing, which is why
executable specs (P-A) come first.

### Recommendation

1. Decide the annotation format (P1), keeping specs as FJS functions.
2. P-A first: contracts in a debug build and spec-driven property tests.
   They use the same annotations and pay off immediately.
3. Organize it as Bend does: laws that people own, proofs that
   assistants write, one gate command in CI.
4. A pilot of P-B (Lean 4) on two small targets with different shapes:
   one bit-level (a NaN box encode/decode pair) and one structural (a
   `fjs/types` container). The pilot shows the annotation burden and how
   much the automation does.
5. Decide between P-B, P-C, P-D and P-F by the pilot. P-D or P-F is the
   long-run home if verification becomes part of the language's
   workflow, as it is for Dafny, Stainless and Bend.

## F* as a tool

The earlier follow-up asked about F* support on our compiler and
interop with an F* subset. F* remains useful as a tool for parts of
this, so the analysis is kept.

### What F* gives and how its code leaves F*

F* is a dependently typed language with refinement types, effects and
SMT (Z3) automation. Proofs and ghost code are erased; what remains is
extracted. At F* master of 2026-12-17 extraction lives in `src/custard`
(an extraction IR called Custard) with printers for OCaml, F#, C and
`.krml`. Two subsets matter:

- **Pure F*** (`Tot`, inductive types, closures, unbounded `int`):
  extracted to OCaml or F# today.
- **Low*** and **Pulse** (machine integers, buffers, stack and heap
  regions, separation logic in Pulse): extracted to `.krml`, which
  KaRaMeL turns into C, Rust or WebAssembly. KaRaMeL's input AST
  (`lib/InputAst.ml`) is 224 lines of OCaml, and F* writes `.krml` as
  JSON. Its Wasm backend (`lib/CFlatToWasm.ml`, through an intermediate
  called CFlat) comes from Protzenko et al., *Formally Verified
  Cryptographic Web Applications in WebAssembly* (IEEE S&P 2019), whose
  translation rules are formalized on paper; HACL* ships Wasm built
  with it.

The F* compiler itself is a large effectful OCaml program that needs
Z3; running *it* on our infrastructure is out of scope. "Support F*"
means taking its *output* into our pipeline.

### Options

| Option | Path | What we get | Estimate |
| --- | --- | --- | --- |
| X1 | KaRaMeL's `.wasm` linked beside a program as a foreign module | verified low-level libraries (HACL*-style crypto, parsers) callable from FJS | 2–6 weeks; KaRaMeL's Wasm keeps its own linear memory and JS loader, so data crosses by copying bytes and machine integers through an adapter, never as `any` |
| X2 | `.krml` (JSON) → our IR's low level, a second frontend beside `from_fast` | Low*/Pulse code compiled by our backend, in our memory and Heap; runtime modules (NaN box, Heap, Containers) could be written and proved in Low* or Pulse instead of hand-written IR | 2–4 months for a first-order subset (machine ints → exact ranges, buffers → Heap blocks, structs → records, stack allocation → locals or arena); our IR's type system (exact ranges, ownership) is close to Low*'s |
| X3 | pure F* → FJS source, a new printer next to OCaml and F# in Custard | F* functions with proved specifications become `.f.js` modules: run on JS engines, NaNVM and our WASM backend, and call or are called by FJS with the same values | 1–3 months for a prototype; needs an F* fork or an upstream contribution |
| X4 | FJS → F*: normalized FAST translated to F* over a model of JS values, with L1's operators as F* functions with specs | proofs about specific FJS modules (L1, rules of `from_fast`) with SMT automation | 6–12 months; this is E2 + E10 of the plan above, done in F* instead of Rocq |

### The interop contract (X3, and X2 at the boundary)

FJS is untyped; F* functions carry refinement types. The contract needs:

1. **A value mapping.** `bool` ↔ boolean; unbounded `int` ↔ `bigint`;
   machine integers ↔ `number` (up to 32 bits) or `bigint`, with wrap
   semantics written out (`UInt32.add_mod` is not `+`); records ↔
   objects in field order; inductives ↔ tagged objects or arrays;
   `list` ↔ arrays; `option` ↔ a tagged form (not `undefined`, which
   would collapse `Some None`); functions ↔ arrow functions. Strings are
   the hard case: F* strings are sequences of code points, FJS strings
   are UTF-16 code units, so the subset needs its own string type or a
   proved conversion.
2. **Entry checks.** A value coming from FJS into an F* function must be
   checked against the function's refinement type at the boundary
   (defensive wrappers, as in Fournet et al., *Fully Abstract Compilation
   to JavaScript*, POPL 2013, which compiled an ML-like source to JS with
   proved wrappers). Without them the F* proofs say nothing about
   calls from FJS.
3. **Calls from F* into FJS** are `assume val` declarations with a
   stated specification: trusted, not proved.
4. **The subset.** Total (`Tot`) functions over first-order data and
   closures; no effects other than divergence-free computation, which
   matches FJS's purity; erased ghost code; no machine-level state
   (that is X2's territory).

### How F* relates to verifying the compiler

- F* is a credible prover for E7 (IR meta-theory): refinement types and
  SMT suit integer ranges, and Pulse suits ownership. It has no
  mechanized Wasm semantics, so for E8/E9 Rocq (WasmCert, Iris-Wasm)
  stays the better choice.
- X2 and X3 add a source language whose programs carry proofs, but each
  proof holds only as far as our compiler preserves meaning, so they
  increase the value of Stages A–D rather than replace them.
- Every option needs F* (OCaml, opam, Z3) in development or CI, which
  is an external tool and needs approval under AGENTS.md §6.

### Recommendation for F*

If F* is wanted as a tool: **X3 first**, as a small prototype (a printer for a
pure, first-order subset plus the value mapping), because it reuses the
whole pipeline and the interop is by construction the same values. **X2
next**, only if we decide to write runtime modules in Low* or Pulse
rather than hand-written IR. X1 only for a specific verified library we
need. X4 is the F* form of P-B/P-C above; Lean 4 or Why3 is the lighter choice
for that.

## Decisions for the owner

- **F1** Which fragment F the compiler promises to accept: (A) all of
  FJS as `spec/` defines it, (B) what the self-hosted compiler uses
  (measured), (C) grown slice by slice as today. Recommend B now, A as
  the goal.
- **F2** Adopt the generic-fallback rule for the backend (Stage A).
  Recommend yes; it is a design rule, not a proof.
- **F3** Whether to plan any mechanized proof now. Recommend no, until
  Stage C; then E7 in Rocq.
- **P1** The annotation format for verified FJS: JSDoc tags whose
  arguments are FJS spec functions (recommended), or specs as calls in
  code (esverify style), or a separate spec file per module.
- **P2** Start with runtime contracts and spec-driven property tests
  (P-A). Recommend yes.
- **P3** Prover for the pilot: Lean 4 (recommended), Why3, Dafny, or
  our own VC generator straight away.
- **P4** Adopt the laws/proofs split and a CI gate (Bend's workflow)
  for verified modules. Recommend yes, with the pilot.
- **F4** Whether to take F* in as a tool: X1–X4 above. Recommend not
  now; X3 only if a concrete need appears.

## References

- A. Haas et al., *Bringing the Web up to Speed with WebAssembly*, PLDI 2017.
- C. Watt, *Mechanising and Verifying the WebAssembly Specification*, CPP 2018 ([pdf](https://www.cl.cam.ac.uk/~caw77/papers/mechanising-and-verifying-the-webassembly-specification.pdf)).
- C. Watt et al., *Two Mechanisations of WebAssembly 1.0*, FM 2021 ([record](https://vtss.doc.ic.ac.uk/publications/Watt2021Two.html)).
- X. Rao, *Designing and Maintaining an Efficient WebAssembly Mechanisation*, thesis 2025 ([pdf](https://www.doc.ic.ac.uk/~pg/publications/Rao2025Designing.pdf)).
- C. Watt et al., *WasmRef-Isabelle*, PLDI 2023 ([talk](https://pldi23.sigplan.org/details/pldi-2023-pldi/5/WasmRef-Isabelle-A-Verified-Monadic-Interpreter-and-Industrial-Fuzzing-Oracle-for-We)).
- X. Rao, A. L. Georges et al., *Iris-Wasm*, PLDI 2023 ([page](https://vtss.doc.ic.ac.uk/publications/RaoGeorges2023IrisWasm.html)).
- D. Youn et al., *Bringing the WebAssembly Standard up to Speed with SpecTec*, PLDI 2024 ([pdf](https://people.mpi-sws.org/~rossberg/papers/Youn,%20Shin,%20Lee,%20Ryu,%20Breitner,%20Gardner,%20Lindley,%20Pretnar,%20Xiaojia,%20Watt,%20Rossberg%20-%20Bringing%20the%20WebAssembly%20Standard%20up%20to%20Speed%20with%20SpecTec.pdf)); [SpecTec has been adopted](https://webassembly.org/news/2025-03-27-spectec/), 2025.
- W. Meier, J. Pichon-Pharabod, B. Spitters, *CertiCoq-Wasm: A verified WebAssembly backend for CertiCoq*, CPP 2025 ([pdf](https://www.cl.cam.ac.uk/~jp622/certicoq-wasm.pdf)).
- X. Leroy, *Formal verification of a realistic compiler*, CACM 2009 (CompCert); S. Rideau, X. Leroy, *Validating register allocation and spilling*, CC 2010.
- R. Kumar et al., *CakeML: a verified implementation of ML*, POPL 2014; Y. K. Tan et al., *The verified CakeML compiler backend*, JFP 2019.
- X. Yang et al., *Finding and understanding bugs in C compilers*, PLDI 2011 (Csmith).
- A. Guha, C. Saftoiu, S. Krishnamurthi, *The Essence of JavaScript*, ECOOP 2010 (λJS).
- M. Bodin et al., *A Trusted Mechanised JavaScript Specification*, POPL 2014 (JSCert); [From JSCert to JSExplain and beyond](https://vtss.doc.ic.ac.uk/slides/From_JSCert_to_JSExplain_and_beyond.pdf).
- D. Park, A. Ștefănescu, G. Roșu, *KJS: A Complete Formal Semantics of JavaScript*, PLDI 2015.
- A. Pnueli, M. Siegel, E. Singerman, *Translation Validation*, TACAS 1998; G. Necula, *Translation Validation for an Optimizing Compiler*, PLDI 2000.
- P. Vekris, B. Cosman, R. Jhala, *Refinement Types for TypeScript*, PLDI 2016.
- N. Vazou et al., *Refinement Reflection: Complete Verification with SMT*, POPL 2018 (Liquid Haskell).
- V. Kuncak et al., Stainless ([Pure Scala](https://epfl-lara.github.io/stainless/purescala.html)); K. R. M. Leino, Dafny; J.-C. Filliâtre, A. Paskevich, Why3.
- C. Schuster, [esverify](https://github.com/levjj/esverify): verification of a JS subset with `requires`/`ensures` and SMT.
- N. Swamy et al., *Verifying Higher-order Programs with the Dijkstra Monad*, PLDI 2013 (JS* by translation into F*).
- V. Taelin et al., [Bend 2](https://github.com/bendlang/bend): BendTT (affine dependent type theory) and BendRT papers in its `paper/`, kernel in `bend2/bendtt.lean`.
- J. Fragoso Santos et al., JaVerT (POPL 2018); Gillian (PLDI 2020).
- C. Fournet, N. Swamy et al., *Fully Abstract Compilation to JavaScript*, POPL 2013.
- J. Protzenko et al., *Formally Verified Cryptographic Web Applications in WebAssembly*, IEEE S&P 2019; [KaRaMeL](https://github.com/FStarLang/karamel); [F*](https://github.com/FStarLang/FStar).
- N. Lopes et al., *Alive2: Bounded Translation Validation for LLVM*, PLDI 2021 ([pdf](https://www-old.cs.utah.edu/~regehr/alive2-pldi21.pdf)).
