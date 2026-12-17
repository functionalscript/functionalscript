# N2: Physical envelopes and provider-relative validity

Source snapshot: main 227c2fc656bffd2d77a6eb8ad764207c7bf624ec.
Companion: nanbox-inventory.md. No runtime changes or ABI approval.

## Provider-relative sets

For type T and provider P distinguish emitted words E, accepted physical
contract A, static envelope S, classifier preimage C, and valid values
in state sigma. Write V for the word projection of valid values.
E subset A (for the provider's own round trip), V subset S, V subset C
where classification is promised. E and A need not coincide. A is a
physical contract, not permission to manufacture an owner. Validity
includes provider identity, token provenance, lifetime and obligations;
two owners may have equal bits. E ranges over successful emissions in
appropriate states, not all words live simultaneously.

For encoded sum alternatives require disjoint S_i. A classifier need
only agree on V_i; it may accept extra words. Overlapping envelopes
mean this proof fails, not necessarily that actual images intersect.
For no-op crossing require the source's possible words be accepted by
the target AND compatible resource identity, authority, lifetime and
transfer semantics. Matching i64 signatures proves none of those.

## Host reconciliation

Read nanvm/lib/src/l0/abi.rs and abi/short.rs and
fjs/ir/l0/host/count/module.mjs at the pinned snapshot.
Rust number() canonicalizes NaN, is_number accepts the broader TAG8
family. Rust inline_kind/unbox use exact scalar constants and full short
patterns. All nine short masks agree with N1; emission is configurable.
Rust unbox has no short-bigint or static-string arm. JS counting host
read handles short bigint and all short strings, and checks host handle
kind; it has no general static-string read arm. JS admission can emit
short bigint when enters is enabled. This is a provider difference,
not evidence of a broken crossing. Audit actual adapters separately.

Rust host payload: bits 2..33 index (32), 34..47 generation (14).
Slab.find checks generation and live slot, slot checks kind. Slab.take
increments generation or retires slot. Host dup makes a new handle
(Rust ABI module contract); JS counting dup increments count and returns
the same word. Thus even compatible bit envelopes do not establish
compatible resource protocols. IR heap payload is different: address
3..31, tag 32..47, bit 2 zero. Static string has no dynamic obligation.

## Canonical physical envelopes

Number: sign 1 bit, exponent 11 bits in [0,2046], fraction 52 bits,
plus exact +infinity, -infinity, canonical NaN. This is a physical
description, not a replacement for f64 arithmetic or canon.
ShortBigInt: positive sign with magnitude [0,2^51-1], negative sign
with magnitude [1,2^51-1]. ShortString: nine full patterns in N1.
Four scalar constants are singletons.
Host references: mask ffff000000000003, value 7ffK000000000002,
K=4..8. IR references: mask ffff000000000007, same value, K=9..D.
Static string: mask ffffffff00000007, value fff9000000000002.
These reference envelopes deliberately include invalid addresses/handles.
Selected providers use subsets; the union is an upper bound for the
combined IR-side family inventory, not a universal host acceptance set.

## Independent arithmetic check

Executed an independent Python integer calculation in ChatGPT's
container, not repository tests. Inputs transcribed from N1 and the
pinned source; no runtime modules executed. Reproduction recipe:

- A cube (m,v) denotes all 64-bit b with b&m=v; assert v&m=v.
- Finite Number: 11 cubes, first zero exponent bit from MSB; preceding
  exponent bits one, remaining bits free. Sign and fraction free.
- Three nonfinite Number and four scalar singletons: seven cubes.
- Nine short-string masks: nine cubes.
- Positive short bigint: mask fff0000000000001, value 7ff0000000000001.
- Negative short bigint: 51 cubes, first one magnitude bit from MSB;
  preceding magnitude bits zero, remaining bits free. Fix sign,
  exponent and low tag as fff0000000000001.
- Ten reference cubes and one static string cube as above.
- For each unordered pair assert ((v1 XOR v2) AND m1 AND m2) != 0.
- Sum 2^(64-popcount(m)) over cubes after establishing disjointness.

Observed: 90 cubes, 4005 unordered pairs, zero intersections.
Finite Number cardinality 18437736874454810624 = 2047 * 2^53.
Total envelope cardinality 18443898577076944903 of 2^64.
The complement is outside this model, not necessarily globally reserved.
This is an exact finite check of the transcribed envelopes, not an
exhaustive audit of constructors, host adapters or resource validity.
The reproduction recipe is documentation, not a new repository script.

## Consequences and limits

The F3 interval-to-cube approach suffices for these envelopes without
a NaN-specific former. A Number envelope needs a finite exponent range
plus three singletons; it must not use the broader classifier as its
canonical image. Negative bigint zero is outside the canonical envelope
even though the decoder accepts it. String canonicality is local to a
format, not global: short, static and dynamic strings can denote the
same text. Likewise host handles can denote the same object. Do not
infer semantic equality from physical disjointness or bit equality.

Classifier generation need not enumerate 90 cubes at runtime: static
proof representation and optimized discriminator are separate. Prove
the chosen discriminator agrees on each valid envelope, or narrow the
contract and establish its preconditions. N3 should compare derived
classifier with current decision tree and independent module composition.

Open: full constructor/checker audit, actual crossing paths, exact
JS handle allocation policy, all selected provider configurations,
and classifier agreement proof. No repository CI/proofs run; no
claim that the entire ABI is verified. No changes to Codex branches.


## N2 independent reproduction (2026-12-14)

Re-executed the following standalone Python 3.10+ calculation from the
N1 inventory on the research branch. The inventory is a research document,
not a file at the historical runtime snapshot. This reproduces the
arithmetic, not the extraction of constants from runtime source.

```python
from itertools import combinations

full = (1 << 64) - 1
cubes = []

def add(mask, value):
    assert value & mask == value
    cubes.append((mask, value))

for i in range(62, 51, -1):
    mask = ((1 << (63 - i)) - 1) << i
    add(mask, mask ^ (1 << i))

for value in [
    0x7ff0000000000000, 0xfff0000000000000,
    0x7ff8000000000000, 0x7ff0000000000010,
    0xfff0000000000010, 0x7ff0000000000020,
    0x7ff0000000000030,
]:
    add(full, value)

for mask, value in [
    (0xffffffffffffffff, 0x7ff0000000000008),
    (0xffffffffff0000ff, 0x7ff0000000000018),
    (0xffffff00000000ff, 0x7ff0000000000028),
    (0xfff000000000000f, 0x7ff0000000000004),
    (0xfffffff0000000ff, 0x7ff0000000000048),
    (0xfffff800000000ff, 0x7ff0000000000058),
    (0xfffc0000000000ff, 0x7ff0000000000068),
    (0xfff0000000000007, 0xfff0000000000004),
    (0xfff000000000000f, 0x7ff000000000000c),
]:
    add(mask, value)

add(0xfff0000000000001, 0x7ff0000000000001)
for i in range(51, 0, -1):
    add(full ^ ((1 << i) - 2), 0xfff0000000000001 | (1 << i))

for k in range(4, 14):
    mask = 0xffff000000000003 if k < 9 else 0xffff000000000007
    add(mask, 0x7ff0000000000002 | (k << 48))

add(0xffffffff00000007, 0xfff9000000000002)
assert len(cubes) == 90
assert all((v ^ w) & m & n for (m, v), (n, w) in combinations(cubes, 2))
print(len(cubes), len(list(combinations(cubes, 2))),
      sum(1 << (64 - m.bit_count()) for m, v in cubes))
```

Observed output: `90 4005 18443898577076944903`.
No repository test or provider validity proof is implied. N3 synthesis
reproduction and N4 crossing audit remain separate tasks.
