# Address-free seal: code units that cannot reconstitute an address

2026-12-07. **Landed** (A1–A5; owner lock 2026-11-28: do not keep the
16-bit trust hole). Coding stack closed the hole before further
checker-refinement coding ([comparison-refinement.md](./comparison-refinement.md));
not a NaNVM-call removal ([no-rust.md](./no-rust.md)). Mixed short / IR /
NaNVM string surfaces and `withHeap` stay a temporary fork until no-rust
step 7.

This note is the design and the landed checker rules: the hole, the
spelling, pack seals, trusted intros, runtime extractors, and how
refinement follow-on must treat the brand.

## 1. The threat (precise)

### What range-`addressless` trusted (historical)

Before A2, a module that defined a counted type could seal one from "bits
that hold no address": literals and integers of at most 16 bits, joined
by `or` and `shl`. The checker's predicate was range-shaped, not
provenance-shaped
([`fjs/ir/check/module.f.js`](../../../fjs/ir/check/module.f.js)):

```js
const unitMost = 0xFFFFn
const addressless = ([type, t]) =>
    (type[0] === 'int' && 0n <= type[1] && type[2] <= unitMost)
    || t[0] === 'lit'
    || (t[0] === 'op' && (t[1] === 'or' || t[1] === 'shl')
        && t[2].every(addressless))
```

Any term whose **type** was `int(0, hi)` with `hi ≤ 0xFFFF` counted,
whatever produced it — including a masked slice of an `unseal`'s `u(64)`.
A2 replaced that predicate with typed pack seals (below).

### Concrete reconstitution the hole allowed (historical)

Before A3/A4, String's short-box helpers wrote the slice shape
range-`addressless` trusted. Historical shape from
[`runtime/string/heap.f.js`](../../../fjs/ir/runtime/string/heap.f.js)
(those arms now call marked `first_unit` / `unit_at` / `short_unit`):

```js
const firstUnit = (b, f) => if_(eq(f, n(0n)),
    and(shr(b, n(8n)), n(0xFFFFn)),
    memoryOf('load16', [unitsOf(checked(b))]))
```

and in [`runtime/string/ir.f.js`](../../../fjs/ir/runtime/string/ir.f.js),
`unitOfTag` / `unitOf` did the same `and(shr(b, shift), mask)` for every
short tag. Those results were typed `u(16)` (`codeUnit = u(16)`), so they
passed range-`addressless`.

The checker's proof once pinned the hole (historical accept cases; A2
flipped them to refuse — see `check/proof.f.js` pack / reconstitution
cases):

```js
// b: u(64) — may be unseal(v) of a live counted owner
takes(seal(cell, or(box, shl(and(shr(b, n(8n)), n(0xFFFFn)), n(8n)))))
// → true  (pre-A2)
takes(seal(cell, and(b, n(0xFFFFn))))
// → true  (pre-A2)
```

Worked attack on a long IR string (kind nibble 9), under the old
predicate:

1. Let `v` be a live owned string whose bits are
   `IR_STRING | p` = `0x7FF9_0000_0000_0002 | p`
   ([`runtime/box/module.f.js`](../../../fjs/ir/runtime/box/module.f.js)).
2. `b = unseal(v)` is `u(64)`. Slice it into 16-bit pieces the old checker
   accepted as addressless:

   ```text
   u0 = and(b, 0xFFFF)
   u1 = and(shr(b, 16), 0xFFFF)
   u2 = and(shr(b, 32), 0xFFFF)
   u3 = and(shr(b, 48), 0xFFFF)   // 0x7FF9 for the IR_STRING high word
   ```

3. Reassemble with the same `or`/`shl` shape range-`addressless` allowed:

   ```text
   forged = or(or(or(shl(u3, 48), shl(u2, 32)), shl(u1, 16)), u0)
   seal(string, forged)   // type-checked pre-A2: second owner of p
   ```

4. Two owners of one heap block: the debug arena traps on the second
   `drop` / `free`. That was a **runtime** net, not a checker guarantee.

Provenance alone is not enough even after branding: UTF-16 units read from
string memory (or round-tripped through a short box) can **numerically**
equal 16-bit chunks of a live `0x7ff9… | p` owner. Unrestricted `or`/`shl`
of approved code units could still reassemble a second counted owner.
Closing the hole therefore needs **both**:

1. a dedicated spelling so raw slices of `unseal` are not address-free
   leaves, and
2. a constrained final layout: address-free `seal` only through the
   **short-box pack path**, not free recursive `or`/`shl` into an
   arbitrary word.

## 2. IR spelling and checker rules (landed)

Design-plan voice in this section and in §§3–4 is historical: the
**Landed** columns, A1–A5 slice table, and Later / pack-edges list are
normative. Residual “today” / “Proposed” / “may land” wording is parked
under Later as optional narrative polish, not open checker work.

### Spelling: brand `CodeUnit` (and narrower pack leaves)

Align with [type-system.md, Names do four jobs](./type-system.md#names-do-four-jobs):
brands over fixed bit widths, no runtime cost. UTF-16 extraction answers
`CodeUnit`; pack fields that are narrower than 16 bits take a **per-tag**
leaf type, matching
[`short.f.js`](../../../fjs/ir/runtime/string/short.f.js)'s `fits7` /
`codes6` and the `fields` masks in
[`ir.f.js`](../../../fjs/ir/runtime/string/ir.f.js). **A1:** a brand
subtypes its width for ordinary integer ops (the result is a plain int);
`as(u(n), brand)` remains the explicit open when a specific int range is
named. Introduction stays closed — never `as(Brand, e)`.

| Piece | Proposal |
| --- | --- |
| `CodeUnit` | `named('CodeUnit', u(16))` — UTF-16 unit; WASM still the carrier of `u(16)` |
| Narrow pack leaves | **`Unit7` = `named('Unit7', u(7))`** for `s4x7`…`s7x7` (required brand — not plain `u(7)`); **`Id6` = `named('Id6', u(6))`** for `s8x6` (alphabet code, not a code unit — already in type-system.md). Plain `u(7)` / `u(6)` are never pack leaves: `and(shr(unseal(v), k), 0x7f)` types as `u(7)` and would re-open the masked-slice hole |
| Introduce (closed) | **Provenance brands are closed.** Only the introductions in [Trusted dynamic introduction](#trusted-dynamic-introduction) below. There is **no** general `as(CodeUnit, e)` (or `as(Unit7, e)` / `as(Id6, e)`) from an arbitrary subtype of the underlying int — a changed result annotation alone does **not** brand a body |
| Eliminate | **A1:** Brand <: width for ordinary ops (result a plain int); `as(u(16), cu)` still names an explicit open when a specific int is required — one direction only |
| Not a String pack leaf | Raw `and`/`shr` of an `unseal` (any mask), a plain `u(16)` / `u(7)` / `u(6)`, `as(CodeUnit, maskedSlice)`, `Memory.load16` outside a marked extractor, or any int not produced by a trusted intro |

#### Trusted dynamic introduction

Extractor bodies still compute plain `u(16)` (`Memory.load16`, or
`and(shr(b, shift), mask)` on short-box bits). Closed `as` means those
bodies cannot type as `CodeUnit` by declaration alone — and must not:
letting any function's result type confer the brand would launder a
masked carrier slice.

**Mechanism (normative for A1/A3):** a primitive branding term that emits
nothing at WASM, spelled e.g. `code_unit_of(e)` / `unit7_of(e)` /
`id6_of(e)`, with `e` a subtype of the underlying width. It is legal
**only** when:

1. **Literal ctor:** `e` is a literal in range (`code_unit(n(0x41))` may
   sugar to `code_unit_of(n(0x41))`), or
2. **Marked IR extractor function:** the enclosing function is an entry
   of the module's `functions` list marked as a string-unit extractor
   (e.g. `extractsCodeUnits: ['unit', 'short_unit', 'unit_s2x16',
   'unit_s8x6', …]`). Inside those bodies, `code_unit_of(e)` accepts
   **any** `e` that subtypes `u(16)` — the trust is the mark, not the
   shape of `e`.

   That covers every branch today's extractors already return:

   | Source in a marked extractor | Why `code_unit_of` is needed |
   | --- | --- |
   | `and(shr(b, shift), mask)` on a short box | plain `u(16)` / `u(7)` bits |
   | `Memory.load16` of IR-string units | plain `u(16)` |
   | `call('String', 'unit', …)` (L0 / NaNVM miss) | imported result is plain `u(16)` ([`l0/module.f.js`](../../../fjs/ir/l0/module.f.js)) |
   | `fromId6(…)` on `s8x6` field bits | arithmetic `u(16)` code unit ([`ir.f.js`](../../../fjs/ir/runtime/string/ir.f.js)) |

   Restricting `e` to only `load16` / masked slices would reject the L0
   and `fromId6` arms during A3. For `s8x6`, map with `fromId6` then
   `code_unit_of`, or brand intermediate `Id6` with `id6_of` inside the
   same marked `unit_s8x6` before mapping.

**JS AST helpers are not extractors.** In
[`heap.f.js`](../../../fjs/ir/runtime/string/heap.f.js), `firstUnit` and
`unitFrom` are JavaScript functions that build IR terms and splice them
into `concat` / `substring` bodies. They do **not** appear in
`withHeap.functions`, so a mark on those helper names is invisible to
the checker. A3/A4 must **lift** branding into checker-visible IR
functions:

- Reuse or extend existing IR extractors (`short_unit`, `unit`,
  `unit_*` from `shortUnits`) as the only sites of `code_unit_of`.
- Replace inlined `firstUnit` / `unitFrom` uses in `concat` /
  `substring` with **calls** of those marked IR functions.
- Do **not** mark `concat` / `substring` themselves as extractors.

Any other use of `code_unit_of` — including in an unmarked function that
happens to return `CodeUnit` — is **reject**. The brand is conferred by
the trusted term in a trusted **IR** function, never by a JS helper name
or by the result type alone. `Unit7` / `Id6` use the same pattern
(`unit7_of` / `id6_of` with mark-scoped `e <: u(7)` / `u(6)`).

#### Reconciliation with `named` / bidirectional `as`

[type-system.md](./type-system.md#names-do-four-jobs) today says `as(T, e)`
converts between a name and its definition **in both directions**. That
contract would let `as(CodeUnit, and(shr(unseal(v), k), 0xFFFF))` brand
the exact carrier slice this note requires the checker to reject, and
would erase the provenance guarantee.

A1 uses **checker-local brands** — introduction is only the dedicated
constructors / marked extractors, with no general `named` / open `as`
into the brand. Generalize those brands to a closed `named` form later
([closed-named.md](../../../fjs/ir/todo/closed-named.md)); that follow-up
amends type-system.md. Do **not** use open bidirectional `named` for
these leaves and hope "approved introduction" prose is enough — that is
inconsistent with type-system.md as written. The refuse table treats
`as(Brand, arbitraryInt)` as **reject** either way.

### Address-free `seal`: String short-box pack only

Replace today's recursive `addressless` `or`/`shl` check with a
**constructor form** check that is **not** address-free for an arbitrary
counted `T`. Short Sergey tags are String's non-reference encodings; a
module that defines another counted type may legally place a new owner
as `or(tagLit, alloc(…))` with a tag that leaves address bits 3–47
clear (the new-owner rule already allows such a `c`). The same bit
pattern is then reproducible as an `s3x16` (or similar) pack of three
`CodeUnit`s — a second owner that would satisfy a naive "any `T`, pack
shape" rule. So:

- **Default:** address-free short-box pack seals are accepted only when
  `T` is **String** (the type whose hooks establish that those tags are
  non-references).
- **Extension (later, not this stack):** another counted `T` may opt in
  only with an equivalent per-type layout / disjointness proof that its
  owner encodings never collide with the short-tag patterns it seals.

An address-free `seal(string, bits)` is accepted only when `bits`
matches one of:

1. **A String tag / empty literal** from
   [`short.f.js` patterns](../../../fjs/ir/runtime/string/short.f.js)
   (empty and the Sergey short tags).
2. **A short-box pack** of a fixed Sergey tag String already uses
   (`empty`, `s1x16`, `s2x16`, … as emit B enables; wider tags when
   enabled): a literal tag combined with exactly `tagLen(tag)` field
   operands at that tag's fixed shifts (`fields` in
   [`ir.f.js`](../../../fjs/ir/runtime/string/ir.f.js)), each operand of
   that field's width:

   | Tag | Field leaf |
   | --- | --- |
   | `empty` | none |
   | `s1x16`, `s2x16`, `s3x16` | `CodeUnit` |
   | `s4x7`…`s7x7` | `Unit7` only (same bound as `fits7`; never plain `u(7)`) |
   | `s8x6` | `Id6` only (alphabet code; pack maps UTF-16 → code as `codes6` does) |

   Today's emit-B `short(c0)` / `short(c0, c1)` in
   [`heap.f.js`](../../../fjs/ir/runtime/string/heap.f.js) is the
   template for `s1x16` / `s2x16`:

   ```js
   short = (c0, c1) => boxed(
       c1 === undefined
           ? or(n(one), shl(c0, n(8n)))
           : or(or(n(two), shl(c0, n(8n))), shl(c1, n(24n))))
   ```

3. **No other String shape.** Free `or`/`shl` of branded leaves into an
   arbitrary word is **not** address-free. `and(unseal(v), 0xFFFF)` is
   not a `CodeUnit` and not a pack. A pack whose leaf exceeds the tag's
   field width (e.g. a full `CodeUnit` in an `s4x7` slot) is **reject**.

### Address-free `seal`: short-BigInt pack (required with A2)

String packs alone are not enough: today's BigInt runtime already seals
short results through the same range-based `addressless` hole.
[`runtime/bigint/module.f.js`](../../../fjs/ir/runtime/bigint/module.f.js)
builds zero as `seal(bigint, n(SHORT_BIGINT))` and every other short
value in `shortOf` as constrained `or`/`shl` of ≤16-bit chunks of a
51-bit magnitude plus a sign bit — and `bigint` is **not** a copy
variant. Replacing `addressless` with String packs only would refuse
every IR BigInt op that returns a short result.

So A2 must also accept an address-free **short-BigInt pack**, and only
for `T = bigint` (layout owned by
[`box/module.f.js`](../../../fjs/ir/runtime/box/module.f.js):
`SHORT_BIGINT = 0x7FF0_0000_0000_0001`, magnitude ≤ `SHORT_MOST` =
`0x7_FFFF_FFFF_FFFF` in bits 1–51, sign in bit 63):

1. **Tag literal alone:** `seal(bigint, n(SHORT_BIGINT))` (canonical
   zero; positive).
2. **Normalized short-BigInt constructor** — prefer a checker-visible
   form, either today's `shortOf` expansion or an IR sugar
   `short_bigint(s, m)` that expands to it:

   ```text
   // ss = if_(eq(m, 0), 0, s)   ← sign normalized; required in the AST
   or(SHORT_BIGINT,
      shl(chunk(m, 0, 16), 1),
      shl(chunk(m, 16, 16), 17),
      shl(chunk(m, 32, 16), 33),
      shl(chunk(m, 48, 3), 49),
      shl(ss, 63))
   ```

   with `s ∈ {0,1}`, magnitude `m ≤ SHORT_MOST`, each `chunk` width as
   written. **The sign leaf must be the normalization term** (or a
   binding of it), not an unrestricted `u(1)`. Otherwise a hand-built
   pack with `m = 0` and `sign = 1` is a negative-zero box that
   `bigintEqual` rejects against canonical `0n` (raw-bit compare in
   [`runtime/bigint/module.f.js`](../../../fjs/ir/runtime/bigint/module.f.js)).
   A2 either recognizes `shortOf`'s exact `if_(eq(mm, 0n), n(0n), s)`
   shape or migrates call sites to `short_bigint(s, m)` whose expansion
   always normalizes. The checker ties that `mm` to the four magnitude
   leaves (`chunk(mm, …)` structurally, or literal congruence) and
   requires `mm ≤ SHORT_MOST`, so a pack whose chunks are zero cannot
   keep a forged `eq` (or a magnitude whose only set bits lie past bit
   50) that evaluates false and emit negative zero. `shortOf` masks its
   magnitude with `SHORT_MOST` before binding `mm`, so the pack local's
   type fits that width even when a caller passes a wider term after a
   runtime range check.

**Leaf rule for short-BigInt (deliberately unlike String):** magnitude
leaves stay **unbranded** (no Mag brand in A2), but they are **not**
arbitrary width-fitting integers. Each must be a specified slice of the
same magnitude `mm` that the sign normalizes — `chunk(mm, from, width)`
structurally (`and(shr(mm, from), mask)`), or a literal congruent to
that slice when `mm` is a literal. Independent `u(16)` / masked
`unseal` chunks that are not those slices are **reject** (they would
break the sign↔magnitude tie). Soundness for the *address* hole still
comes from the forced `SHORT_BIGINT` tag (bit 0 set; disjoint from
dyn-ref). Identical magnitude slices used as a free `seal` operand or
as a String pack leaf remain **reject**.

Optional later hardening: brand Mag leaves; not required to delete range
`addressless`.

BigInt long results stay on the new-owner form
(`seal(bigint, or(IR_BIGINT, alloc(…)))`). No other counted `T` may use
the short-BigInt pack without its own layout proof.

New-owner seals (`seal(t, f(…))` / `seal(t, or(c, f(…)))` with
`counts: 'new'`) are unchanged for every counted `T`. Lifetime-pass copy
seals are unchanged. The debug arena trap stays as defense in depth
behind the landed checker rule.

### What the checker must reject (normative list)

| Input to `seal(T, ·)` of counted `T` | Pre-A2 (range trust) | Landed (A2+) |
| --- | --- | --- |
| Masked carrier slice as a free `seal` operand (no pack tag) | accepted (range ≤ 16) | **reject** |
| Free `or`/`shl` outside a typed pack | accepted if leaves ≤ 16 | **reject** |
| Short-box pack sealed as a non-String counted `T` | accepted (range trust) | **reject** — String pack is String-only |
| Short-BigInt pack sealed as a non-`bigint` counted `T` | accepted (range trust) | **reject** — short-BigInt pack is bigint-only |
| Plain / masked int as a **String** pack leaf (no `code_unit_of` etc.) | accepted | **reject** — String leaves need trusted brands |
| `as(CodeUnit, maskedSlice)` / `code_unit_of` outside a marked extractor | n/a | **reject** — closed / marked intro only |
| `code_unit_of` inside a marked String extractor | n/a | **accept** |
| `short(CodeUnit, …)` / String pack over branded leaves + String tag | accepted | **accept** (String only) |
| `seal(bigint, n(SHORT_BIGINT))` / normalized `shortOf` (optional later `short_bigint` sugar) | accepted (via range `addressless`) | **accept** (bigint only; tag + normalized sign) |
| Short-BigInt pack with unrestricted sign leaf (`m = 0`, `sign = 1`) | accepted if bits ≤ 16 | **reject** — negative zero; require normalization |
| `seal(t, f(…))` new-owner form | accepted | **accept** (unchanged) |

Proof obligations (checker proofs, both stages where seal is checked):

- Forged reconstitution refused, including code-unit-sized chunks that
  **numerically** match address fragments of `IR_STRING \| p`.
- Short-box construction via `firstUnit` / `short_unit` / pack helpers
  still type-checks.
- Short-BigInt construction via `shortOf` / `SHORT_BIGINT` still
  type-checks; A2 must not break `runtime/bigint`.
- H3 string proofs stay green; no requirement to unify NaNVM string form
  2 or retire `withHeap` in this stack.

## 3. Runtime impact and migration list

Scope is the **seal / code-unit surface**, not a cleanup of mixed string
hosts. Do not expand into retiring form-2 NaNVM strings or deleting
`withHeap`.

| Module / site | Pre-A2 type / shape | Migration (landed A1–A4) |
| --- | --- | --- |
| `runtime/string/heap.f.js` — `codeUnit`, `firstUnit`, `unitFrom`, `short`, `short_unit`, `unit` | JS helpers inlined `u(16)` into `concat`/`substring`; `short_unit` / `unit` are real IR fns | Lifted inlined helpers to **calls** of marked IR extractors; mark only those IR fns; `short` takes `CodeUnit`; String pack only |
| `runtime/string/ir.f.js` — `codeUnit`, `unitOfTag`, `unitOf`, `shortUnits`, `unit` export | same | Marked `unit` / `shortUnits` entries; `code_unit_of` only in those bodies; `Unit7` / `Id6` via `unit7_of` / `id6_of` when enabled |
| `runtime/string/short.f.js` — `pack` / patterns | JS-side bigint pack (`fits7`, `codes6`) for hosts and proofs | Unchanged layout; IR pack-form check mirrors per-tag widths |
| `runtime/bigint/module.f.js` — `shortOf`, `zero`, short results | sealed via range `addressless`; `shortOf` already normalized sign when `m = 0` | A2: accept normalized `shortOf` / optional later `short_bigint(s, m)`; refuse unrestricted sign leaf; magnitude chunks unbranded but must be slices of the normalized `mm` |
| `runtime/bigint/module.f.js` — `short_string` / `digitUnit` | sealed computed digit/`'-'` units into `ONE_UNIT`/`TWO_UNITS` String packs via range trust | Branded those leaves (`digit_unit` / marked helpers) — not covered by the short-BigInt pack |
| `check/module.f.js` — `addressless`, seal branch ~850 | range + recursive `or`/`shl` | String pack + short-BigInt pack (each type-scoped) + per-field leaf rules; range-only trust deleted |
| `check/proof.f.js` — `addressless` cases | accepted `and(shr(b,…), 0xFFFF)` | Flipped those to **refuse**; added String pack-accept, short-BigInt pack-accept, cross-type pack-refuse, wide-leaf refuse, forged-reconstitution cases |
| `fjs/ir/README.md` / `defined-hooks.md` | documented range trust + hole | Point at this note; describe both packs + brands |
| Other `u(16)` uses (indexes are `u(31)`; Id6 alphabet stays separate) | not seal leaves | No change unless a site seals from them |

Out of scope for this stack (temporary forks / later steps):

- `withHeap`, form-2 NaNVM strings, `linkCrossing`, park/`nanvm_*`
- Rope, one-byte strings, emit-policy churn beyond what pack typing needs

## 4. Staged coding plan (small PR slices)

Design-first preference: this note may stay stack-open; coding PRs may
open under it (SESSION stack; git base only, no GitHub `stack_on`).
Each slice is one feature, with proofs, git-based on the previous head.

| Slice | Diff | Proofs / checks |
| --- | --- | --- |
| **D0 (this PR)** | Design note + expanded todo; cross-links | `tsc`; docs only |
| **A1** | Checker-local brands + `code_unit_of` / `unit7_of` / `id6_of` + extractor mark; **no** open `as(Brand, e)`; no type-system.md carve-out (see [closed-named.md](../../../fjs/ir/todo/closed-named.md)) | proofs: literal ctor ok; `code_unit_of` outside mark refused; `as(CodeUnit, slice)` refused. **Landed as checker-local `['brand', name]`**; boolean `extractsCodeUnits` mark on the IR function; literal-ctor path does not see through `let_`; no `short_bigint` sugar yet |
| **A2** | Replace `addressless` with **String pack** (branded leaves) + **short-BigInt pack** (tag + **normalized sign**; magnitude leaves = slices of that `mm`); flip `check/proof.f.js` | forged reconstitution refused; negative-zero pack refused; normalized `shortOf` accepts; new-owner ok. **Landed before A3** with digit helper + temporary marked `pack_s1`/`pack_s2` (not range-trusted); `shortOf` keeps the normalizing `if_` inline in the seal operand (no `short_bigint` sugar yet) |
| **A3** | Mark **IR** extractors (`unit`, `short_unit`, `unit_*`); put `code_unit_of` only in those function bodies; exports answer `CodeUnit`; `linkString` opens with `as(u(16), …)` | extractor proofs; unmarked / JS-helper-only branding refused; linked `string.unit` is plain `u(16)`. **Landed** |
| **A4** | `heap.f.js`: replace inlined `firstUnit` / `unitFrom` with calls of marked IR extractors; short concat/substring arms use branded results + String pack; retire `pack_s1`/`pack_s2`; **do not** mark `concat`/`substring` | H3 string host proofs still green; no `withHeap` cleanup. **Landed** |
| **A5** | Docs pass: README / defined-hooks final prose; delete the coding-stack todo; park design Later here / [closed-named.md](../../../fjs/ir/todo/closed-named.md); actionable pack/mark edges in [addressless-pack-edges.md](../../../fjs/ir/todo/addressless-pack-edges.md) | markdown only. **Landed** |

Slice A2 may land before A3/A4 only if a temporary adapter still types
today's extractors through an introduction the checker accepts inside
String — prefer A3 before flipping the refusal if that adapter is
noisier than migrating extractors first. Owner's call at coding time;
the todo list keeps both orders visible.

## 5. Interaction with checker refinement (follow-on)

[comparison-refinement.md](./comparison-refinement.md) formalises shipped
H2b interval narrowing. Preference order: **seal / addressless docs (and
their coding stack) before new refinement work**.

Why that order matters for this hole:

- H2b narrows by **range**. The hole is exactly "range ≤ 16 ⇒
  address-free." New refinement rules must **not** treat a narrowed
  `int(0, ≤0xFFFF)` as sufficient for address-free `seal`, or the brand
  is bypassed the moment a comparison proves a bound.
- A `CodeUnit` brand is not an interval fact. Refinement may narrow the
  **underlying** integer after an open/`as` to `u(16)`, but re-entering
  `CodeUnit` needs an approved introduction — the same rule as §2. The
  formal note should state that brands / named types are outside the
  interval lattice (or are preserved opaquely), so a join/loop never
  synthesises a `CodeUnit` from a plain int.
- Pack-form checking is structural on terms, not on ranges; refinement
  proofs should not need to re-derive pack shapes. Keep pack validation
  in the seal rule, not in `compared` / `learned`.

Non-blocking: reading and extending comparison-refinement **prose** can
proceed in parallel with D0; **coding** that adds refinement surface or
relies on range-as-ownership waits until A2's refusal is in place (or
lands under A2 with an explicit "brands are opaque" clause in the same
stack).

## Later / open questions

Parked after A1–A5 — not further design-PR churn on the seal rules above.
Closed-`named` generalization is tracked separately:
[closed-named.md](../../../fjs/ir/todo/closed-named.md).

**Decided in A1–A4 (kept for readers):**

- Extractor mark is a boolean `extractsCodeUnits` on the IR function
  (like `slot`), not a module name list.
- A2 recognizes `shortOf`'s normalizing `if_` in the seal operand (no
  `short_bigint` sugar yet). Sign's `eq(m, 0)` is tied to packed
  magnitude chunks; `m` must fit `SHORT_MOST`.
- A1 literal-ctor `code_unit_of` does **not** see through `let_` (argument
  must be a `lit`); inside a marked extractor any subtype of the width
  is accepted.
- A3 L0 `String.unit` edge: explicit `as(u(16), …)` at `linkString` on
  linked `string.unit`; IR export stays `CodeUnit`.
- A2 branded `digit_unit` / `short_string` leaves; Memory `dec_put` still
  stores plain digit ints.

**Still open / parked edges:**

- Optional `short_bigint(s, m)` sugar that always normalizes sign
  (clearer than matching `if_` AST).
- Pack type-scoping checks only the sole held variant name (`string` /
  `bigint`), not that `target` is `Any.any`. A custom counted type whose
  only variant is also named `string`/`bigint` could seal these packs
  even though its hooks may treat the bits as an owner encoding. No such
  type exists in the tree; require `Any.any` (+ variant) if we harden
  (Codex on #4363 — edge case).
- Optional Mag/Sign brands for short-BigInt magnitude chunks (not needed
  for address-freedom once tag + normalized sign tied to `chunk(mm, …)`
  are required).
- Optional narrative polish: rewrite remaining §§2–4 design-plan prose
  (scattered “today” / “may land” / staged-plan voice) fully into
  past-tense history. Not a checker defect; Codex round 3 on #4379.

Actionable checker defects (effectful magnitude; `inline: 'always'` on
marked extractors) live in
[addressless-pack-edges.md](../../../fjs/ir/todo/addressless-pack-edges.md)
so they stay in the `todo/` inventory after the A1–A5 tracker is gone.

## Related

- [defined-hooks.md](./defined-hooks.md) — seals of counted defined types
- [`fjs/ir/README.md`](../../../fjs/ir/README.md) — address-free pack prose
- [comparison-refinement.md](./comparison-refinement.md) — follow-on;
  brands opaque to the interval lattice
- [no-rust.md](./no-rust.md) — seal / addressless Done (was remaining **1**)
- [type-system.md](./type-system.md) — `named` brands
- [closed-named.md](../../../fjs/ir/todo/closed-named.md) — post-A1
  closed `named` generalization
- [addressless-pack-edges.md](../../../fjs/ir/todo/addressless-pack-edges.md)
  — parked pack / mark defects after A5
- [nan-box-patterns.md](./nan-box-patterns.md) / [`short.f.js`](../../../fjs/ir/runtime/string/short.f.js) — pack layouts
- [long-strings.md](./long-strings.md) — H3 done; this does not reopen it
