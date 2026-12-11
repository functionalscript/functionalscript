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

Questions for review: prefer a layout of Product over a separate
packed former? Is the restricted unsigned first slice sufficient as a
starting point? The exact data syntax, layout identity, brand authority
and integration with existing seal are open. Continue F3–F4 as a
conditional design without assuming these choices are approved.
