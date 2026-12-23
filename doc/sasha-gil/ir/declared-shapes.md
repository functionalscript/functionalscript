# Declared shapes: a checker that does not know the runtime

2026-12-23. **Decided by the owner, not built.** This is step C3 of
[runtime composition](../../../fjs/ir/todo/runtime-composition.md)
together with the near-term goal B of [direction.md](./direction.md):
no knowledge of the FunctionalScript runtime in the IR checker, and
representation definitions that one component owns. It reads `main` at
7fbe9b97. Code starts after the pending branches merge. One claim
below, [that the brands can go](#brands), is the author's reading and
is not verified yet; its gate is written there.

## What is tied together today

| Where | What it knows of another module's layout |
| --- | --- |
| [`check/module.f.js`](../../../fjs/ir/check/module.f.js) | Imports `SHORT_BIGINT` and `SHORT_MOST` from `runtime/box`, `fields` from `runtime/string/ir` and `patterns` from `runtime/string/short`. One rule needs them: the address-free pack of `sealCounted` (`stringPack`, `shortBigintPack`, about 170 lines), which also names the variants `string` and `bigint`. |
| The IR core | The brands `CodeUnit`, `Unit7` and `Id6` and the operators `code_unit_of`, `unit7_of` and `id6_of` are the layout of FunctionalScript's short strings, in `types.ts`, `module`, `check`, `lifetime`, `wasm`, `c`, `print` and `inline`. |
| [`runtime/box`](../../../fjs/ir/runtime/box/module.f.js) | Holds the NaN box's partition together with String's and short BigInt's patterns, while `IR_BIGINT`, `IR_ARRAY`, `IR_OBJECT` and `IR_FUNCTION` sit in their own modules. |
| A long string's block | Its layout (a 4-byte length, 2-byte units, block type `0x40`, `IR_STRING` ORed with the address) is written by hand in String, in Containers (`join`, `host_string` and the host readers) and in BigInt (`toString`). `stringType` is defined three times. |
| [`runtime/any`](../../../fjs/ir/runtime/any/module.f.js) | Imports the short-string patterns for `kind` and for the literal encoding. |
| The WASM and C emitters | A literal is 16-bit units above `unitShift`, or a length-prefixed UTF-16 block. |
| The JS host | Imports `box`, `string/short`, `bigint` and `containers`. |

So the 8-bit strings of
[one-byte-strings.md](../../../fjs/ir/todo/one-byte-strings.md) would
change String, Containers, BigInt, Any, the checker, both emitters and
the host.

## Part 1. The seal rule

### What the rule protects

A `seal` of a counted type from plain bits must not make a second
owner of a block. Today the checker asks that the term is built by one
of the layouts that it knows. A condition that needs no runtime is
enough: **the word is provably no reference, and provably a word of
the variant**.

### Decision 1: declared patterns and known bits

A sealed type's definition gains data, as `literal.encoding` already
is data there:

```
shapes: {
  owners: [mask, value][]          // the words that hold a count
  free:   [variant, mask, value][] // a variant's words that hold no address
}
```

A word is in a pattern when `word & mask === value`. For `any`,
`owners` is `[REF_TAG, DYN_REF]`, and `free` is the nine short-string
patterns of `string/short.f.js` and the short bigint's pattern.

The checker does two things, and names no module, variant or layout:

1. **On a definition:** each pattern of `free` excludes each of
   `owners`: `mask_f & mask_o & (value_f ^ value_o) !== 0`.
2. **On `seal(t, bits)`:** it computes the known bits of the term and
   proves `bits & mask === value` for a pattern of `free` whose
   variant `t` holds. A literal is known whole. `shl(x, literal)`
   shifts what is known of `x` and knows the low bits as zero. `or`
   and `and` combine bit by bit. Of any other term the bits above its
   type's range are zero and the rest unknown.

For `s2x16` the tag is `0x7FF0_0000_0000_0028` and two 16-bit fields
sit at bits 8 and 24. Only bits 8 to 39 are unknown, the pattern's
mask `0xFFFF_FF00_0000_00FF` reads none of them, and the match is
proved. The low two bits are `00` and a reference's are `10`, so the
word is no owner.

The other forms of `sealCounted` stay as they are: a new owner
straight from its call, the lifetime pass's copy, and a slot's value.

What this rule does not check, and the old one did: that a short
bigint's sign is normalized. That is the value's canonical form, not
its ownership ([decision 3](#decision-3-negative-zero)).

Alternatives the owner saw: layout tables supplied by the module with
today's structural match (the brands and the sign rule stay special);
packed products and encoded sums as type formers
([representation algebra](./representation-algebra.md), still
deferred by direction.md until a witness needs them, and not closed
off by this decision); a trusted constructor, which weakens the check.

### Brands

**Decision 2: remove `CodeUnit`, `Unit7`, `Id6`, their three
operators and the `extractsCodeUnits` mark, after the new rule has
replaced the old one.** That closes
[closed-named.md](../../../fjs/ir/todo/closed-named.md) with no new
mechanism.

The reasoning: slices of a pointer packed under a short string's tag
make a string of junk units, not an owner, since the tag's bits
exclude the reference pattern. With no literal tag nothing is known,
and the seal is refused.
[addressless.md](./addressless.md#concrete-reconstitution-the-hole-allowed-historical)
says that both a branded leaf and a constrained layout are needed.
This note claims that the second is enough where the layout pins the
tag's bits. **That claim is not verified.** Its gate:

- the new rule first runs beside the old one, and they must agree on
  every proof;
- every refusal of `check/proof.f.js` and
  `check/addressless.proof.f.js` still refuses with the brands gone;
- an independent review before the brands are removed.

### Decision 3: negative zero

The short bigint's zero-normalized sign leaves the checker. BigInt
keeps one constructor of a short bigint, and its proof holds that the
constructor never makes negative zero. The checker no longer
guarantees it.

### What else the checker takes from the runtime

`Memory` of `l0` is the target's contract and stays. `ref` and
`hostRename` of `l0` came with NaNVM's `Ref` functions; whether they
are still live is a small task of its own, outside C3.

## Part 2. Shared representation definitions

### Claims

`box` keeps only the word's partition: numbers, scalars, the
reference, its kind nibble and the block's address. Each component
exports a typed **claim**: its variants, its patterns, its reference
nibble and its block type in the heap.

The composition root
([`from_fast/composition`](../../../fjs/ir/from_fast/composition/module.f.js),
where C2 already checks `Heap.type_of`) gathers the claims. It refuses
two components that claim overlapping patterns, one nibble or one
block type, and it builds from them the type's `shapes`, Any's `kind`
classifier and the literal encoding. Any no longer imports
`string/short`. One source gives both the checker's rule and `isRef`,
so they cannot part. These are the carrier and disjointness
obligations of
[representation-v3-decision.md](./representation-v3-decision.md), on
the working runtime.

### Decision 4: String's contract for other components

Containers, BigInt and Number build and read strings through String:
whether bits are a string, the most units, a new string of `n` units
and its filling, the length, a unit at an index, a copy of units, and
a comparison of units.

First as `StringRep`, a record of term builders that a component takes
as a factory parameter, `containers(stringRep)`. The runtime is built
this way already (`blockTerm`, `memoryOf`); the IR does not change and
the emitted code is the same bytes. TypeScript types the boundary and
the IR checker does not see it. Each field is named and typed so that
it can later become an IR function with `inline: always`, which the
checker would see; that step needs a type for a string being filled
and waits for a witness.

### Decision 5: literals and hosts

Now: the declarative `encoding` gains the width of a block's unit,
which is what 8-bit strings need. Later, by a decision of its own: a
general `data` term, the address of immutable bytes. A static string
is then `seal(string, or(STATIC, data(…)))`, which the known-bits rule
takes, and the emitters stop knowing strings.

Hosts read the codec from the same claim. The C host's constants are
generated into `program.h`.

### Decision 6: the witness

Long strings of 8-bit units, as a second String provider. It changes
only `runtime/string` and the provider's selection, and every proof
passes with both. That is C5 for strings.

## What does not change

- `any` stays one sealed type, and no type former is added.
- The emitted code. Steps 2 to 7 give the same bytes for the seven
  baselines of runtime-composition.md, taken again on a fresh `main`
  before step 2.
- Heap, R1 to R5, the host contract, and the generic linker of
  [composition-boundaries.md](../../../fjs/ir/todo/composition-boundaries.md).

## Steps

One small PR each.

1. This note.
2. The known-bits evaluator and `shapes` in a type's definition. The
   new rule runs beside the old one.
3. The checker moves to the new rule. `stringPack`, `shortBigintPack`
   and the imports of `runtime/*` leave it; BigInt's constructor and
   its proof take the sign.
4. The brands go.
5. Claims: `box` is split, Any is built from claims, and composition
   checks disjointness.
6. `StringRep`: Containers, BigInt and Number write no string block.
7. Literals and hosts read the claim.
8. The witness: 8-bit strings.

## Related

- [after-step-7.md, S6](./after-step-7.md): the general design task,
  assigned to ChatGPT. This note takes from it F2's packed product as
  the meaning of the known-bits rule, V3's obligations, and S6d's
  conclusion to generate classifiers only where needed. It adds no
  description language.
- [direction.md](./direction.md) held the checker's String and BigInt
  rules until a separate decision of the owner. Decisions 1 to 3 are
  that decision.
- [abstract value construction](../../../fjs/ir/todo/abstract-value-construction.md):
  the rule of decision 1 serves an unrelated sealed type as it serves
  `any`.
