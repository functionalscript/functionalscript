## Restore logical operators in EDAG

**Priority:** P2
**Status:** wip — the owner decided on 2026-12-02 to restore them, with
the option this proposal takes for each choice below

### Problem

Source `&&`, `||` and `??` are lowered in AST-to-FAST sugar
([`js/ast/sugar/logical`](../../js/ast/sugar/logical/module.f.js)) to a
binding and a conditional, and canonical EDAG rejects the three tags
([source logical operators](../README.md#source-logical-operators)). The
lowering removed three cases from evaluators and analysis. It also costs:

- **Graph size and evaluation.** `a ?? b` is
  `(t === null ? true : t === undefined) ? b : t`: twice the nodes of the
  operator and two comparisons per evaluation, measured in the README's
  table. Every logical operator adds a binding for its left operand
  unless that operand is already a reference.
- **The graph no longer says what the source says.** A graph's content hash
  names the lowered shape, and every tool that shows a graph shows the
  lowered shape.
- **Recovering the spelling is a second implementation.** The JavaScript
  serializer recognizes the three conditional shapes and writes the
  operators back (`lazyIf` and `nullish` in
  [`js/ast/serializer`](../../js/ast/serializer/module.f.js)), and the
  graph view in [`compiler/graph`](../../compiler/graph/module.f.js) and the
  corpus generator in [`nanvm`](../../nanvm/module.f.js) still name the
  operators. Each of these restates what the lowering took away.

### Proposal

Normalized FAST and canonical EDAG carry `&&`, `||` and `??` again. Sugar
stops lowering them, and each consumer handles them as the lazy operators
they are: the left operand is established, and the right operand only where
the left does not decide the result. This is the semantics
[`?:`](../README.md) already has positionally, so the operators use the
conditional's lazy-region machinery: the right operand is a lazy region,
as a conditional arm is.

- **Node.** `['&&', a, b]`, `['||', a, b]`, `['??', a, b]` — the spelling
  EDAG had before, and the one the source and the spec use.
- **Admission.** Graphs built since the lowering hold only conditionals,
  which stay valid EDAG: nothing is refused and no adapter is needed.
  Content hashes of source that uses the operators change back; a stored
  blob keeps its bytes. The `formerLogicalTags` proof is replaced by proofs
  that the tags are admitted and lazy.
- **Tail positions.** The right operand of each operator is a tail
  position: `a || f(x)` with `f` the function itself stays a loop, as it is
  today through the conditional. Losing that would be a regression.
- **Other producers.** Logical assignments and sugar's other internal
  choices that now build a conditional through `logicalValue` use the
  restored operator where it says the same thing.
- **Backends.** The JavaScript evaluators and serializers use the operators
  directly. The [IR lowering](../../ir/from_fast/README.md) lowers them to
  its own branch, since it admits the conditional form today.

Choices, each settled by the owner on 2026-12-02 as this proposal takes it:

1. **A class of its own.** Before the lowering, the three tags sat in
   `op2Id`, with `lazyOp2Id` naming the lazy ones so that consumers could
   agree. Proposed: a separate `Logical` node type and schema, so the type
   checker makes every consumer that dispatches on `Op2` decide about
   laziness, rather than one list every consumer has to remember. The
   alternative is the former `op2Id` membership.
2. **Rust.** Proposed: restore `Any::logical_and`, `logical_or` and
   `nullish_coalescing` in `nanvm/lib`, each taking its right operand as a
   thunk, as they were, so that the generated Rust spells one VM method per
   operator like every other operator. The alternative is for the Rust
   serializer to spell each operator as a binding and its existing
   conditional, with no VM API.
3. **Recovered spelling.** Proposed: delete `lazyIf` and `nullish` from the
   JavaScript serializer once no producer emits the lowered shape, so a
   source `a ? a : b` is written as itself. The alternative keeps them as
   a peephole for conditionals that users write.

### Tasks

- [x] The owner settles the three choices.
- [ ] **Consumers.** Schema and types; reference evaluation and the value
      evaluators; analysis, demand, sharing and loop analysis; `to_fast`
      (with source and tail); the FAST types, preparation and both
      serializers; the IR lowering; Rust per choice 2. Producers still
      lower, so the proofs build graphs with the tags by hand.
- [ ] **Producers.** Sugar, `edag/from_fast/source`'s `logicalExp`, the
      `nanvm` corpus generator and `edag/testlib` emit the tags; the
      generated fixtures are regenerated; the [EDAG README](../README.md),
      [function text](../function-text.md), the compiler and serializer
      READMEs and [the operator spec](../../../spec/operators/README.md)
      describe the restored operators.
- [ ] **Cleanup.** Remove what no longer has a caller (`sugar/logical`, the
      serializer's recognizers per choice 3), and delete this file.

### Acceptance evidence

- The right operand is established only where the left does not decide the
  result; a failing unselected right operand stays unevaluated, nested
  operators and conditionals included.
- `null`, `undefined`, `false`, `0`, `-0`, `NaN`, `""`, truthy primitives,
  objects and functions as the left operand return that exact value and
  identity.
- A self-call in the right operand is still an eligible loop transition,
  and a call in the left operand is still one call.
- Interpreted, JavaScript and Rust outputs agree; graphs of source that
  uses the operators contain the tags and no lowering bindings.

### Related

- [Source logical operators](../README.md#source-logical-operators) — the
  lowering this reverses, with its measurements.
- [functionalscript/functionalscript#3145](https://github.com/functionalscript/functionalscript/pull/3145)
  — the pull request that lowered them, and the removed
  `short-circuit-conditionals.md` in its diff, with the lowering's
  rationale.
- [Binding identity](../../js/ast/todo/binding-identity.md) and
  [FAST vocabulary helpers](../../js/ast/todo/fast-vocabulary-helpers.md)
  — both cite `sugar/logical`.
- [EDAG stage 1 discussion](../../../todo/edag-stage1-discussion.md),
  subject 3 — the lazy operators as the branch extension path.
