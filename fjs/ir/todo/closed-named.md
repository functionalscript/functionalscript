## Closed named brands

**Priority:** P3
**Status:** open — trigger after addressless A1 checker-local brands

### Problem

[type-system.md §Names do four jobs](../../../doc/sasha-gil/ir/type-system.md#names-do-four-jobs)
states that `named` costs nothing at run time and that `as(T, e)` converts
between a name and its definition **in both directions**. Bidirectional
`as` into a brand would let
`as(CodeUnit, and(shr(unseal(v), k), 0xFFFF))` introduce a provenance
brand from an arbitrary subtype of the underlying int — the exact carrier
slice the addressless seal design must refuse
([addressless-code-units.md](./addressless-code-units.md);
[PR #4359](https://github.com/functionalscript/functionalscript/pull/4359)).

The addressless stack therefore keeps A1 on **checker-local** closed
brands (`code_unit_of` / marked extractors, no open `as(Brand, e)`), so
the seal refusal surface is not blocked on a language-wide `named`
change. That leaves the IR without a general closed-`named` form, and
leaves type-system.md's bidirectional contract unamended.

### Proposal

Extend `named` with an optional closed / provenance brand: `as` from the
definition *into* the name is refused except via dedicated constructors
/ marked intros; `as` from the name *out* to the definition stays.
Document the carve-out on type-system.md when this lands. Generalize
addressless's checker-local `CodeUnit` / `Unit7` / `Id6` brands to that
form, and retire the checker-local-only machinery once the general
former exists.

This is an IR eDSL / type-system change (type-system.md), not a
FunctionalScript surface feature; the benefits and drawbacks below are
the design gate for later implementation.

#### Benefits

- One mechanism for provenance brands instead of a permanent
  checker-local special case beside open `named`.
- Provenance that range refinement cannot synthesize: a narrowed
  `int(0, ≤0xFFFF)` is not a closed `CodeUnit`.
- Addressless brands become ordinary closed `named` types; other IR
  modules can reuse the same closed form without new primitives.
- type-system.md's `as` story matches what the checker actually
  enforces for closed names.

#### Drawbacks

- Splits `named` into open and closed forms: every reader of
  type-system.md and every `as` site must know which form a name is.
- Checker and docs complexity: closed-intro rules (literals, marked
  extractors, dedicated ctors) live in the former, not only in String.
- Compatibility with today's bidirectional `as` prose: open names keep
  both directions; closed names refuse `as` in — a deliberate break
  from the current contract for those names only.
- Migration cost once A1 has shipped checker-local brands: rewire
  those brands onto closed `named` and delete the temporary intro
  path, or carry two mechanisms until that lands.

**Trigger:** after addressless A1 lands checker-local closed brands (and
the addressless refusal surface no longer depends on inventing
`named`). A1–A5 need **not** wait on this file if A1 stays
checker-local. A1 itself does not depend on this issue under that
option.

**Depends on this:** later IR work that wants true closed `named` brands
(and retiring checker-local brand machinery). None of A2–A5, under the
checker-local A1 default.

### Tasks

- [ ] Amend type-system.md §Names: closed / provenance `named` carve-out
      (`as` in refused except dedicated / marked intro; `as` out stays)
- [ ] Implement closed `named` in the IR type former / checker
- [ ] Migrate addressless brands (`CodeUnit`, `Unit7`, pack-`Id6`) from
      checker-local to closed `named`; retire checker-local-only intro
- [ ] Proofs: open `as(Brand, e)` refused; marked / literal intro accepted;
      `as` out to the underlying int still works

### Related

- [type-system.md §Names do four jobs](../../../doc/sasha-gil/ir/type-system.md#names-do-four-jobs)
  — contract to amend
- [addressless-code-units.md](./addressless-code-units.md) — A1 parks
  closed `named` for later; a one-line pointer from that file to this
  issue follows once
  [PR #4359](https://github.com/functionalscript/functionalscript/pull/4359)
  merges (its design note expands the deferral)
- [todo/134-nominal-types-proposal.md](../../../todo/134-nominal-types-proposal.md)
  — TypeScript `Nominal` narrowing; different layer, not this issue
