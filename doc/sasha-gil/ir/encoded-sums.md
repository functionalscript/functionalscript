# Representation algebra: encoded sums

**Proposal F3–F4**, conditional on [physical products](./representation-algebra.md).
P3 is a working hypothesis, not an approved API.

## Sum semantics and representation

A sum is a named disjoint logical alternative with a payload.
An explicit-tag representation stores a discriminator separately;
an encoded representation derives it from the payload encoding.
Both use variant and match. The representation is part of physical
type identity. Existing Sum and sealed only/match provide precedents,
not evidence that arbitrary conditional narrowing is implemented.

For each alternative i let R_i be its set of valid physical words.
Initially require equal word width and carrier, and pairwise disjoint
R_i. Injection of a valid payload preserves the word and transfers
exactly its existing obligations. A sum's encoding set is the union
of its alternatives. No new tag is inserted. Overlapping encodings
are refused even if their logical types or brands differ.

For resources, use a conservative numeric superset of valid words
for disjointness; membership in it does not establish provenance.
A valid sum value already carries the active alternative's validity
and obligations. Resource introduction remains F6–F7.

## Decidable disjointness

For unsigned interval fields and packed products, recursively flatten
fields to bit positions. Expand an interval into aligned power-of-two
blocks (binary prefixes), each represented by a mask/value cube.
A singleton fixes every bit; a full-width interval fixes none.
Combine disjoint field cubes by OR of masks and values; unions
concatenate cube sets. A pair of cubes intersects iff
((v1 XOR v2) AND m1 AND m2) == 0.
Two alternatives are disjoint iff every cross-pair conflicts.
This is exact for the pure finite grammar, conservative for opaque
brands and resources. Expansion can be exponential in field count:
bound the work and refuse an unproved layout, never accept on timeout.
A symbolic decision diagram or direct interval solver is an alternative
if real witnesses exceed the budget. Do not mandate cube expansion
as the runtime classifier.

Witness: ShortBigInt has sign=0, exponent=0x7FF, magnitude 0..2^51-1,
tag=1; its negative alternative has sign=1 and magnitude 1..2^51-1.
Sign proves disjointness; the negative zero word is excluded.
A 32-bit protocol sum with top nibble A versus B and arbitrary
28-bit payload is an independent witness. Two differently named
full-width u32 payloads cannot form an encoded sum.

## F4: narrowing judgments

For a stable local a of encoded sum S and a subset Q of its alternatives,
test(a,Q) returns bool. On the true edge refine a to S intersect Q;
on the false edge refine a to S minus Q. Empty subsets are unreachable.
Nested subsets flatten for classification, while named paths preserve
logical alternative identity. A nested injection requires an explicit
embedding path if ambiguous. No general structural subtype relation
between unrelated nominal types is implied.

The refined binding is the same local, not a second owner. A borrow
remains a borrow; consuming a in either branch consumes the original
obligation. At a join, retain only refinements valid on every reachable
incoming edge, and require compatible ownership states under existing
lifetime rules. A moved value cannot be resurrected by a join.
Refinement attaches to binding identity, not a spelling or repeated
expression. Shadowing or rebinding cannot inherit stale facts.
A test of an effectful expression evaluates it once via a local.

Two candidate surfaces:
- intrinsic membership test, with match as the existing structured form;
- equality of a recognized discriminator and a constant variant tag,
  including the complementary branch.

For the latter, kind must be a certified discriminator of this sum,
not any function returning an integer. Its mapping from alternatives
to logical tags must be known; grouped tags refine to the corresponding
subset. An arbitrary user predicate does not introduce a refinement.
A stored bool or arbitrary boolean algebra need not propagate facts in
the first slice. Existing match on bool alone does not establish a
relation to a different local.

Example (illustrative):

    if kind(a) == StringKind:
        if a is Short2:
            return a.first
        else:
            return String.unit(a, 0)
    else:
        return 0

The inner representation projection is permitted only where String's
representation is visible (F5). The outer test may use the logical
kind of multiple physical alternatives. The same word reaches each
branch. For an owned a, a consuming operation in the String branch
must consume the same owner, not a duplicate; other branches must
also satisfy lifetime checking. Copy-only alternatives may discharge
no resource obligation, subject to F6–F7.

## Lowering and inlining

Keep typed discriminator/membership semantics through checking and
rewrites, or retain an independently checkable refinement witness.
Lower to bit tests only after the last pass needing these facts.
A custom classifier is acceptable only if its equivalence is proved
or its authority explicitly scoped and reviewed; not an arbitrary
assertion. Existing kind hooks are a comparison baseline.
No extra instruction for injection or refinement itself; tests and
field extraction still cost instructions. Compare generated WAT and
binary against existing dispatch, including grouped tags. No measured
result yet.

## Validation matrix

| Witness | Required result |
| --- | --- |
| ShortBigInt sign alternatives | disjoint; negative zero refused |
| overlapping numeric ranges or identical branded carriers | reject unproved disjointness |
| unequal carriers | reject no-op injection |
| independent protocol sum | same generic rules |
| Any to String to Short2 | nested refinement, same word |
| false branch and join | complement and conservative merge |
| arbitrary predicate or shadowed local | no unjustified refinement |
| effectful operand | evaluate once |
| owned or borrowed alternative | no new owner, no extra dup/drop |
| consume in one arm then use after join | reject |
| inline and recheck | preserve proof and ownership |
| scalar Any including canonical NaN | prove full partition before claiming support |

The complete scalar Any partition, including f64c bit encoding and
reserved patterns, is not established by the unsigned grammar alone.
F5 must settle abstraction and visibility; F6–F7 must settle resource
sums, conditional obligations and provider authority. No executable
changes or new approved contracts are implied.
