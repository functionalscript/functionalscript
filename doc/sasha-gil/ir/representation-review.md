# Critical review of F1–F8

Design review, not implementation approval or executed validation.
Based on the F1–F8 stack and a source read of current main's check,
lifetime, wasm and inline modules. The source read is selective, not
a pinned full audit. No performance or CI results.

## Findings

1. P3's previous score advantage over P2 is not established. A separate
   Packed former can share implementation rules; a common Product can
   introduce representation branches throughout existing passes. Compare
   a shared internal physical representation with both surface models.
   Do not count former names as a measure of complexity.
2. check/module.f.js recognizes stringPack and shortBigintPack under
   onlyVariant. A generic pure packed introduction could replace these
   shape recognizers, but cannot replace provenance or closed-brand
   authority. A resource-bearing packed product is outside F1's pure
   unsigned grammar. F7's ownership equation alone does not authorize it.
3. lifetime/module.f.js counted tests sealed and not isCopy; bindingOf
   treats products holding counted values as views, modeOf takes only
   counted types. dupOf/dropOf operate on sealed hooks. General owned
   products therefore require changes to binding modes, transfer,
   scope cleanup and the independent owned checker, not just a recursive
   capability predicate. Compare an opaque sealed composite first.
4. wasm/module.f.js carrier derives localsOf; field emission computes
   offsets by flattened carrier lengths; sealedMatch is special-cased.
   Packed representation must change make, field, locals, signatures,
   block/loop results and indirect call compatibility consistently.
   No-op injection does not imply zero cost for classification or packing.
5. inline/module.f.js explicitly preserves integer local refinement,
   widens narrower arguments, and treats linear values specially.
   Kind hooks cannot be always-inline today. Start with existing match
   and its binder rather than general predicate facts. A source eDSL
   convenience can express tests through match if evaluation and ownership
   are preserved. Cross-module privileged inlining is not a prerequisite.
6. F5 summaries need not expose every field, but a conservative summary
   is sufficient for disjointness, not arbitrary raw-word validation.
   Exact ABI matching requires an actual binding mechanism; the current
   WASM signature cannot prove it. Prefer static composition first.
7. F8 typed providers shift trust, not remove it. A linear builder can
   enforce exclusive authority only if no other aliases escape.
   Bounds, initialization, relocation and recoverable publication remain
   provider proof obligations. Do not claim a verified heap.
8. F8 closure partial initialization is an audit question. Current
   make_crossable publishes final length before capture item calls;
   establish actual recoverability before proposing a header change.
   Normal and recovery traversal must preserve distinct effects (R2).
9. The unsigned grammar does not establish the full Number partition.
   Canonical NaN, infinities, signed zero and reserved encodings require
   a separate proof against actual box classification. Do not migrate Any
   before this. Negative zero BigInt may be classified by a broad tag
   while excluded from the valid constructor image.
10. Failure dispositions and automatic drop authorization are separate
    from nominal identity. Do not make generic recovery or linear storage
    prerequisites for pure packed construction.

## Competing reduced designs

A: keep sealed types and existing slot hooks; replace runtime-specific
   pure pack recognizers with checked generic constructors.
B: add pure physical products and encoded sums, using existing match,
   then compose opaque resource interfaces.
C: full F1–F8 including general owned products/sums and typed storage.

A is a migration control, not necessarily a final architecture.
B is the recommended first experimental target; C remains a long-term
hypothesis. P2/P3 remain open within B. No quantitative ranking justified.

## Ordered experimental gates (require owner approval before code)

V1: independent pure 32-bit protocol and short string pack, compare A
and B; reject overlap, out-of-range, raw brand forging, preserve once
evaluation. Compare emitted WAT and binary to current construction.
V2: independent encoded sum and ShortBigInt sign split, use match,
prove complement and carrier identity; bound static disjointness work.
V3: opaque PacketA/B composition, reject incompatible physical contract;
complete actual Number partition before attempting Any.
V4: independent linear close and OptionalFile, compare opaque sealed
composite with general ownership. Require independent owned-checker
negative proofs, no extra dup/drop, no use after move. Only then decide
whether owned Product and general Sum are justified.
V5: typed provider buffer, actual failure path audit and R2 structural
helper experiment; compare trusted surface to existing marks. Do not
change recovery policy, headers or host ABI without separate decision.

Each gate should record changed checker/pass surfaces, proof coverage,
actual generated instructions and remaining trust assumptions. Stop or
simplify if the reduced design satisfies the motivating use cases.
No gate has been executed here. Existing F1–F8 checkmarks mean design
documents, not proof completion. Do not close the task.
