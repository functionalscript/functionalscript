# Representation algebra: physical products

**Proposal, checkpoint F1–F2.** No new contract is approved by this note.
The source baseline is [f86fe564](https://github.com/functionalscript/functionalscript/tree/f86fe56476fbf0e5305c8a49015d37ae63174cb5).

## Direction

Compare A (checked constructors), B (declarative layouts), C (scoped
trusted introduction), and D (typed physical representations).
Prefer investigating B+D: a layout of an ordinary type, not a second
descriptor language. A and C remain controls. No runtime-specific names
should enter the checker. See [definition](./definition.md#the-ir-on-one-page),
[closed names](../../../fjs/ir/todo/closed-named.md) and
[addressless](./addressless.md).

The existing IR has Int, Product, Sum, Sealed, Code and Brand, make/field,
variant/match, and sealed subsets (only). A packed product need not be
a new logical type former. Its layout may instead be a checked physical
representation of Product. Compare both designs before choosing the API.

## Product alternatives (owner reviewed the comparison)

The owner approved the comparative analysis, not an executable API or
a final choice of former. Existing layout prose is not a constraint on
the outcome.

| Model | Meaning | Main tradeoff |
| --- | --- | --- |
| P1 | Logical Product with separate layout | Representation independence, but physical compatibility needs separate tracking |
| P2 | Packed as a distinct type former | Local physical composition, but potentially duplicates make/field semantics |
| P3 | Product with representation as part of its type | Shared logical rules and explicit physical identity; requires representation-aware checking |

For x=1, y=2, a 32-bit product with x in the high half encodes
0x0001_0002; the reversed layout encodes 0x0002_0001. A call expecting
the latter must not silently accept the former as the same physical
value. P1 can enforce this too, by tracking layout separately or
requiring conversion; it is not inherently unsound.

P1 is attractive for representation-independent computations: a pair
may use two locals during arithmetic and one word in storage. P2 makes
nested packing natural: RGB of three 8-bit fields is 24 bits, and
RGBA can contain RGB and an 8-bit alpha in 32 bits. P3 can express
both, using a shared product semantics with Flat and Packed
representations. A nested field's physical width is distinct from
its standalone machine carrier. The 32/64-bit restriction below
applies to complete initial word witnesses, not to nested field widths.

Illustrative P3 spelling (not an API):

    product(fields)          // flat
    packed(fieldsWithWidths) // same logical former, physical layout fixed

Both use make and field, with common field typing and ownership
rules; lowering differs. Layout identity is explicit for fixed
representations. Conversion between different layouts is not a
no-op cast. A representation-independent optimization may change
internal layout only while preserving observable behavior and ABI.

Use existing integer ranges for constants and unsigned fields;
singleton ranges plus explicit widths suffice for these witnesses.
No separate constant or bit type former is required by them.

### Comparative assessment

Illustrative equal-weight scores (1–5), not measured results:

| Criterion | P1 | P2 | P3 |
| --- | ---: | ---: | ---: |
| Locality | 3 | 5 | 5 |
| Physical identity | 2 | 5 | 5 |
| Composition | 3 | 5 | 5 |
| Encoded unions | 3 | 5 | 5 |
| Shared checker rules | 4 | 3 | 5 |
| Logical independence | 5 | 3 | 4 |
| Optimizer freedom | 5 | 3 | 4 |
| Few concepts | 3 | 4 | 5 |
| Total | 28 | 33 | 38 |

P3 is the working favorite, conditional on the next checkpoints.
The scores assume P1 keeps layout outside logical type identity and
P2 has distinct former rules; sharing implementation could narrow
the difference. No checker complexity or performance measurement
supports a final ranking yet.

### Symmetry to investigate in F3–F4

Product may have Flat and Packed representations; Sum may have
explicit-tag and encoded representations. Reuse make/field and
variant/match semantics where sound. Encoded sums need additional
carrier compatibility and disjointness checks. Membership and
narrowing must preserve the same owner or borrow, and must not
introduce extra conversion, dup or drop. This symmetry is a
hypothesis, not a decision to add four independent formers or to
change the current Sum API.

## F1: finite unsigned fields

For the first slice, a field has width w > 0 and an integer interval
[l,h], with 0 <= l <= h < 2^w. A singleton interval is a constant field.
Width is physical, not inferred solely from the interval: a zero in a
24-bit field still occupies 24 bits. No signed, float, pointer or
resource encoding is specified by this slice.

Encoding is the unsigned binary representation padded to w bits.
Decoding is defined only for words in the interval. The image of encode
is the set R(T); decode(encode(v)) = v. This describes physical values,
not semantic equality of abstract strings.

Closed brands retain their introduction restrictions. A numeric
membership test establishes range, not provenance. A projection from a
valid branded field preserves its brand; arbitrary bits do not acquire
one. For a pure numeric field, range suffices. Whether a future proven
address-free layout can dispense with particular brands is an explicit
later owner decision, not a relaxation here.

## F2: packed products

A candidate layout assigns each field a width and offset in a W-bit
word. Start with W = 32 or 64, positive widths, no overlap and complete
coverage; padding is an explicit constant field. Reject negative offsets,
overflow past W, duplicate fields, overlap and unspecified bits.
Offsets count from the least significant bit, independently of memory
byte order. No implicit truncation or wrap.

For a product with fields x_i at offsets o_i, encode is the bitwise OR
of encode_i(x_i) shifted left by o_i. Projection masks and shifts the
field back, then decodes it. Nonoverlap establishes the round trip for
each field. Evaluate each input exactly once in existing product order,
including unused singleton fields if they are supplied as expressions;
an alternative syntax omitting singleton inputs may avoid that issue.

The logical type and selected physical layout must travel together
through checking, calls and lowering. Equal logical product shapes
with different layouts are not automatically carrier-compatible.
Choose between layout-indexed types and explicit representation
conversion in F5; do not silently reinterpret.

A product of pure fields is copy. A resource field is outside this
slice: packing a raw integer cannot acquire an owner. In particular
a valid physical word is not a proof of a valid sealed counted value.

### String witness

The existing s2x16 pattern in
[runtime/string/short.f.js](../../../fjs/ir/runtime/string/short.f.js)
is represented by these fields (illustrative notation):

| Field | Width | Offset | Type |
| --- | ---: | ---: | --- |
| prefix | 24 | 40 | singleton 0x7FF000 |
| second | 16 | 24 | CodeUnit |
| first | 16 | 8 | CodeUnit |
| suffix | 8 | 0 | singleton 0x28 |

The constant fields derive mask 0xFFFF_FF00_0000_00FF and value
0x7FF0_0000_0000_0028. For first=0x41 and second=0x42 the word is
0x7FF0_0000_4200_4128. The mask test recognizes numeric shape only;
it does not introduce a closed brand from arbitrary bits.
The current addressless seal also requires the destination's
non-reference encoding guarantee. F3 and F6 must establish that
connection before any existing seal restriction can be removed.

### Independent witness

A pure 32-bit protocol word with a 4-bit constant 0xA at offset 28,
a 12-bit sequence at offset 16 and a 16-bit payload at offset 0
uses exactly the same rules. Sequence=0x123, payload=0x4567 gives
0xA123_4567. No String, BigInt or Any name participates.

### Proof obligations for later executable validation

| Witness | Expected |
| --- | --- |
| pack/project both boundary values of each field | round trip |
| out-of-range field or overlapping layout | reject |
| raw masked bits used as closed CodeUnit | reject |
| pack of pure fields used to forge counted owner | reject |
| effectful field expression | evaluated once, in order |
| independent protocol word | same rules, no runtime imports |
| equivalent existing short String pack | same bits; compare lowering |

These are design witnesses, not executed proofs. Existing code is
unchanged. No performance result is claimed.

## Checkpoints and questions

F3–F4: encoded unions, disjointness, membership and narrowing.
Include both branches, nested narrowing, same owner/borrow, stable
evaluation and no extra dup/drop or conversion. F5: abstraction and
representation visibility. F6–F7: resource provenance and obligations
in products/unions, external providers. F8: typed storage, initialized
prefix and traversal; do not equate traversal with release or recount.
Validation: compare existing checker/lifetime/lowering and independent
examples; owner decision before executable contracts change.

Questions for review: does P3 remain preferable after encoded sums,
resource ownership and lowering are formalized? Is the restricted unsigned first slice sufficient as a
starting point? The exact data syntax, layout identity, brand authority
and integration with existing seal are open. Continue F3–F4 as a
conditional design without assuming these choices are approved.
