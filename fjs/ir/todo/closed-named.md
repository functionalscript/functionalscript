## Closed named brands

**Priority:** P3
**Status:** open — trigger after addressless A1 checker-local brands

### Problem

[type-system.md §Names do four jobs](../../../doc/sasha-gil/ir/type-system.md#names-do-four-jobs)
states that `named` costs nothing at run time and that `as(T, e)` converts
between a name and its definition **in both directions**. Bidirectional
`as` into a brand would let an arbitrary subtype of the underlying int
become a provenance brand — for example branding a masked slice of an
`unseal`'s bits as a code unit. The addressless seal work must refuse
that introduction so range-trusted ≤16-bit pieces cannot reconstitute a
counted owner
([addressless.md](../../../doc/sasha-gil/ir/addressless.md)).

That stack therefore shipped a **first coding slice (A1)** with
**checker-local** closed brands only — not a change to general `named`:

- Brand types over fixed widths, e.g. `CodeUnit` over `u(16)`, and
  narrower pack leaves such as `Unit7` over `u(7)` and `Id6` over
  `u(6)`.
- Trusted dynamic intro primitives (e.g. `code_unit_of(e)` /
  `unit7_of` / `id6_of`) that emit nothing at WASM, legal only as a
  literal ctor or inside a **marked** IR extractor function — not via
  open `as(Brand, e)` and not by result-type annotation alone.
- Open bidirectional `as` into those brands is **refused** in the
  checker for this slice.

Later addressless slices (pack-form seal refusal, marking String
extractors, lifting JS helpers, docs) can use those checker-local
brands without waiting on this issue. That leaves the IR without a
general closed-`named` form, and leaves type-system.md's bidirectional
contract unamended.

The A1–A5 coding stack is landed; the design note is
[addressless.md](../../../doc/sasha-gil/ir/addressless.md) (D0 in
[#4359](https://github.com/functionalscript/functionalscript/pull/4359)).
This issue restates only the A1 brand surface the trigger depends on.

### Proposal

Extend `named` with an optional closed / provenance brand: `as` from the
definition *into* the name is refused except via dedicated constructors
/ marked intros; `as` from the name *out* to the definition stays.
Document the carve-out on type-system.md when this lands. Generalize
A1's checker-local brands (`CodeUnit` / `Unit7` / `Id6` and their
`*_of` intros) to that form, and retire the checker-local-only machinery
once the general former exists.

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

**Trigger (checkable on `main` once A1 merges):** the IR checker accepts
the A1 brand surface above — branded widths with marked / literal
`*_of` intro and refused open `as(Brand, e)` — and the addressless
refusal work no longer needs to invent a general `named` change to stay
sound. Later addressless coding slices need **not** wait on this file
while they still use checker-local brands. A1 itself does not depend on
this issue under that option.

**Depends on this:** later IR work that wants true closed `named` brands
(and retiring checker-local brand machinery). Later addressless slices
that keep A1's checker-local brands do not.

### Tasks

- [ ] Amend type-system.md §Names: closed / provenance `named` carve-out
      (`as` in refused except dedicated / marked intro; `as` out stays)
- [ ] Implement closed `named` in the IR type former / checker
- [ ] Migrate A1 brands (`CodeUnit`, `Unit7`, pack-`Id6`, and their
      `*_of` intros) from checker-local to closed `named`; retire
      checker-local-only intro
- [ ] Proofs: open `as(Brand, e)` refused; marked / literal intro accepted;
      `as` out to the underlying int still works

### Later / open questions

Parked for the implementation PR (not further design chasing on this
filing):

- Exact eDSL spelling for closed vs open `named` (flag, separate
  former, or per-name attribute).
- Whether closed intro stays the same marked-extractor / literal
  `*_of` surface A1 uses, or a more general constructor API.
- Order of migrating A1 brands onto closed `named` relative to later
  addressless coding slices that still call checker-local intros.

### Independence criterion

The following is an investigation criterion, not approval to implement
closed names now. Obtain an owner design decision before changing the
core; the independent examples task must not depend on that change.

The generalized form should admit a brand declared by an unrelated IR
module without adding its name or introduction operator to the core.
Specify who may introduce it, how that authority is scoped, and how
inlining preserves it. A range check alone must not establish provenance.
Whole-representation validity is a separate question tracked in
[abstract value construction](./abstract-value-construction.md).

### Related

- [type-system.md §Names do four jobs](../../../doc/sasha-gil/ir/type-system.md#names-do-four-jobs)
  — contract to amend
- [addressless.md](../../../doc/sasha-gil/ir/addressless.md) — landed
  seal / addressless design and A1 brand surface; points here for
  post-A1 closed `named`
- [todo/134-nominal-types-proposal.md](../../../todo/134-nominal-types-proposal.md)
  — TypeScript `Nominal` narrowing; different layer, not this issue
