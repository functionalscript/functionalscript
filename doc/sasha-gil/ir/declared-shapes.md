# Declared shapes: a checker that does not know the runtime

2026-12-23. **Decided by the owner; implementation in progress.** This is step C3 of
[runtime composition](../../../fjs/ir/todo/runtime-composition.md)
together with the near-term goal B of [direction.md](./direction.md):
no knowledge of the FunctionalScript runtime in the IR checker, and
representation definitions that one component owns. It reads `main` at
7fbe9b97. Code starts after the pending branches merge. One claim
below, [that the brands can go](#brands), is the author's reading and
is not verified yet; its gate is written there. An independent review
of 2026-12-24 (ChatGPT, on #4949) supported the decisions and asked for
the conditions that the text marks as *review*; it changed none of the
six.

The account below starts at the original design baseline. For the newer
implementation checkpoint see [Steps](#steps), and for the independent
steps 3–4 evidence see [declared-shapes-gates.md](./declared-shapes-gates.md).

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

The checker does three things, and names no module, variant or
layout:

1. **On a definition:** the declaration is well formed, and each
   pattern of `free` excludes each of `owners`:
   `mask_f & mask_o & (value_f ^ value_o) !== 0`. Each pattern of
   `free` excludes each of another variant in the same way (*review*
   of the implementation, 2026-12-24), so a word of `free` is of one
   variant; two patterns of one variant may share words. Well formed
   (*review*): each mask and value fits the type's carrier, a value
   sets no bit outside its mask, each variant is one of the type's,
   and a type that counts, one with `dup` and `drop`, declares at
   least one owner. With an owner declared, a pattern of `free` whose
   mask is empty excludes nothing and is refused by the first rule.
2. **On a new owner** (*review*): the word of `seal(t, f(…))` or
   `seal(t, or(c, f(…)))`, where `f` counts `new`, provably matches a
   pattern of `owners`, with the address bits that the rule of today
   leaves to the call, bit 3 to the top of its word, unknown. So
   `owners` is no free assertion: a definition that leaves a pattern
   out cannot seal the owners of that pattern, and `free` can never
   hold a word that a new owner may be. An owner here is any word
   that holds a count, whatever the count is of: the rule reads
   `counts: 'new'`, not a heap. That the hooks `dup` and `drop` count
   exactly the words of `owners` stays the provider's contract, held
   by its proofs and by building both from one source; the checker
   does not read the hooks' bodies. This is an obligation of the
   provider and no result of the rule (*review*, 2026-12-24): that
   every new owner of the production runtime matches the declared
   pattern shows that the declaration fits the code of today, and
   proves nothing of a declaration that leaves an owner out.
3. **On `seal(t, bits)`** of the address-free form: it computes the
   known bits of the term and proves the match with a pattern of
   `free` whose variant `t` holds.

#### Known bits

The IR's integers are exact ranges and its operators are exact: none
wraps. A bit operator takes unsigned integers only, a shift's count
is below 64 by its type, and a `shl` whose exact result needs more
than one word is refused
([`check/operators`](../../../fjs/ir/check/operators/module.f.js)).
The emitters must give these exact values, as they do today: an `i32`
shift whose count may reach 32 is emitted on `i64`. So the evaluator
describes the IR's values, not a target's instructions, and no
carrier's wrap or shift-count rule enters it (*review*: a count of 64
that WASM would read modulo 64 is refused before it is evaluated; the
witnesses below pin that).

What is known of a value is two 64-bit masks, `zero` and `one`, with
`zero & one === 0`:

| Term | `zero` | `one` |
| --- | --- | --- |
| a literal `v` | `~v` | `v` |
| `or(a, b)` | `a.zero & b.zero` | `a.one \| b.one` |
| `and(a, b)` | `a.zero \| b.zero` | `a.one & b.one` |
| `shl(a, literal k)` | `a.zero << k`, and the low `k` bits | `a.one << k` |
| `match` and `if_` | the bits that every arm that returns knows as zero | likewise, as one |
| `let` and a local | those of the bound term | likewise |
| any other term of an unsigned type `int(lo, hi)`, `lo >= 0` | the bits above `hi`'s highest | none |
| anything else | none | none |

A type whose range may be negative gives nothing (*review*). A
pattern matches when `(zero | one) & mask === mask` and
`one & mask === value`. There is no solver, and a term outside the
table is unknown, which refuses.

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

What the rule proves, and what it does not (*review*). Three facts
are separate, as
[representation-v3-decision.md](./representation-v3-decision.md#four-facts-that-stay-separate)
keeps them:

- **No ownership:** proved, by the three rules above.
- **Validity of the representation:** proved as far as the patterns
  say, that the word classifies as the variant. An invariant between
  fields, such as the bigint's sign, is not.
- **Authority to construct:** unchanged and checked apart, as today:
  only the module that defines a sealed type may `seal` it
  (`unsealed(env, target)`, the first test of `sealCounted`), and the
  type's nominal identity is compared before any pattern is read.
  Only the predicate of the address-free pack is replaced.
  `shapes` gives nobody that authority.

`shapes` is data on an existing sealed type. It is no packed product,
no encoded sum and no description language, and it does not check a
provider's bodies: the classifier that the hooks run and the patterns
agree by being built from one source and by proof, not by this rule.

The checker proves the rule on the term that it is given and keeps no
mark of an earlier proof. It runs after the lifetime pass and after
the linker's inlining, so it sees their terms. The emitter's
`inlineHooks` runs after the last check, as today, and must keep the
value of each term, which its own proofs hold.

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
tag's bits: if the word is in a pattern of `free`, and that pattern
excludes every pattern of `owners`, the word is no owner, whatever
its fields came from. The review of 2026-12-24 agrees with the
argument and holds the removal until the gate below is passed. Its
gate:

- the new rule first runs beside the old one, in shadow, and each
  case of every proof falls into one of four classes (*review*):
  both accept; both refuse; the old accepts and the new refuses,
  which is a regression to fix; the old refuses and the new accepts,
  which is a relaxation that is listed one by one with the invariant
  that the old refusal protected. A relaxation is admitted in three
  kinds only (*review*, 2026-12-24): **provenance**, where the old
  invariant was where a field's bits came from; **another form**,
  where the term makes a word that the old rule takes written
  otherwise; and **an obligation moved to a provider that is
  verified**, where the old rule kept an invariant of the variant's
  values that a decision gives to the component, as decision 3 gives
  the canonical zero of a short bigint to BigInt. The third kind is
  admitted only once the provider's constructor and its proof exist,
  so until then the old rule stays the one that decides. A relaxation
  that would make an owner or a seal outside the defining module is a
  defect of the new rule;
- witnesses of the new rule's own edges: a shift by 64 and by a count
  that is no literal, a field wider than its place, a range that may
  be negative, a 32-bit value in a 64-bit word, `match` and `if_`
  arms that disagree, a malformed declaration (no owner, an empty
  mask, a value outside its mask), and a term as the lifetime pass
  and the inliner leave it;
- the brands' other uses, read on `main` at 7fbe9b97: the emitters
  erase them to their widths, the lifetime pass and the printer only
  pass them on, and beside the checker only String, BigInt and Number
  write them, as pack leaves and as the results of marked extractors.
  No interface of `l0` and no lowering names them. The audit is
  repeated on the tree that step 4 starts from;
- the independent review is closed for step 4 on its own, after
  steps 2 and 3 have run.

### Decision 3: negative zero

The short bigint's zero-normalized sign leaves the checker. BigInt
keeps one constructor of a short bigint, and its proof holds that the
constructor never makes negative zero. The checker no longer
guarantees it.

The guarantee moves from the checker to the provider (*review*), so
it holds only where every way to a short bigint goes through that
constructor. Step 3 lists them and proves each: the IR functions of
BigInt, the literals that lowering makes, and the host's admission
(`shortBigintBits` of `runtime/box` makes zero positive). A generic
way to keep it in the checker exists, a declared forbidden pattern,
here the one word `0xFFF0_0000_0000_0001`, that a seal must provably
miss. It is not taken now, and is the fallback if the constructor
cannot be kept the only way.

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
classifier and the literal encoding. Today's `kind` stays the
baseline (*review*): the built classifier must give the same emitted
bytes, and where it one day does not, a proof of agreement over the
patterns comes first. Any no longer imports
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
and waits for a witness. A matching TypeScript shape proves nothing
of allocation, filling or ownership (*review*): the terms that a
`StringRep` builds are checked where they land, in the component's
functions, by the same lifetime pass and checker as today, and each
provider brings the String proofs.

### Decision 5: literals and hosts

Now: the declarative `encoding` gains the width of a block's unit,
which is what 8-bit strings need. Later, by a decision of its own: a
general `data` term, the address of immutable bytes. A static string
is then `seal(string, or(STATIC, data(…)))`, which the known-bits rule
takes, and the emitters stop knowing strings.

Hosts read the codec from the same claim. The C host's constants are
generated into `program.h`. A shared codec is not admission
(*review*): that a reference belongs to this heap and is live stays
the host contract's to check.

### Decision 6: the witness

Long strings of 8-bit units, as a second String provider. It changes
only `runtime/string` and the provider's selection, and every proof
passes with both. That is C5 for strings. The provider is selected
explicitly at the composition root, and two providers whose claims
differ are never linked into one program (*review*).

## What does not change

- `any` stays one sealed type, and no type former is added.
- Every short string's representation: `empty`, `s1x16`, `s2x16`,
  `s3x16`, `s4x7`, `s5x7`, `s6x7`, `s7x7` and `s8x6` keep their tags,
  the places of their fields, their density and their codecs. A brand
  is its width's integer in WASM and in C already, so removing the
  brands changes what the checker proves and not one emitted
  instruction: no check at run time, no allocation and no wider word
  is added (the owner and the second review, 2026-12-24).
- The emitted code. Steps 2 to 7 give the same bytes for the seven
  baselines of runtime-composition.md, taken again on a fresh `main`
  before step 2.
- Heap, R1 to R5, the host contract, and the generic linker of
  [composition-boundaries.md](../../../fjs/ir/todo/composition-boundaries.md).

## Step 2, as built (2026-12-24, local)

[`check/known`](../../../fjs/ir/check/known/module.f.js) holds the
evaluator, the pattern tests and the declaration's test, beside the
checker, which does not read it yet. Run in shadow over the checked
production runtime, the new rule takes all 208 address-free packs
that the old one takes, and all 53 new owners match the owner
pattern: evidence that the declaration fits today's code, and no
proof that a declaration is complete. Of 26 refusals of
`check/addressless.proof.f.js`, 15 still refuse and 11 are
relaxations, none of which makes an owner. By the gate's three kinds:

| Kind | Case of the proof | What the old refusal kept |
| --- | --- | --- |
| provenance | string, a plain `u(16)` leaf | the leaf is a code unit by its brand |
| provenance | string, a masked slice of a word as a leaf | the same |
| another form | bigint, the sign leaf not normalized, magnitude 1 | the sign is written as `if m = 0 then 0 else s` |
| another form | bigint, the sign by `lt`, magnitude 1 | the same |
| another form | bigint, four fields and no field at 49 | the magnitude is written as four chunks |
| another form | bigint, a field at 50 and not at 49 | the chunks stand at 1, 17, 33 and 49 |
| another form | bigint, a part `add(1, 2)` | each part is a shifted chunk |
| moved to the provider | bigint, magnitude 0 with a literal sign 1 | no negative zero |
| moved to the provider | bigint, magnitude 0 with a sign whose test is `eq(1, 0)` | no negative zero |
| moved to the provider | bigint, the sign normalized by another local | no negative zero |
| moved to the provider | bigint, `u(16)` leaves that are no chunks of the normalized local | no negative zero |

Four cases can make a negative zero: the last one's magnitude may be 0
while its sign is normalized by another value. They stay refused by the old rule until
step 3 has BigInt's one constructor and its proof.

## Step 2, in the checker (2026-12-24)

The declaration and the call of the new rule, beside the rule of today:

- `SealedDef` has an optional `shapes` ([types.ts](../../../fjs/ir/types.ts)).
  `Any` declares one owner, a dynamic reference, the nine short-string
  layouts of `runtime/string/short` and the short bigint.
- The checker refuses a module whose defined type declares shapes that
  are not well formed (`malformed`, with the type's own variants, carrier
  width and whether a value of it may be a counted owner): `Any.any's
  shapes: …`. That last part is the checker's own notion of a resource
  and no new one (*review*): a counted type names a `dup` and a `drop`,
  both, as the checker refuses one without the other, and its values own
  but those of its `copy` variants, so it owes an owner's pattern where
  a variant is not `copy`. A type with neither hook is linear: its values
  are owners too, but no rule of a seal reads its shapes, so a
  declaration on it is refused rather than left unread.
- In `sealCounted` the new rule is a veto and no more. A new owner, with
  a tag or with none, and an address-free pack pass the rule of today
  first, unchanged, and then, where the target declares shapes, the
  declared shapes must hold the word too: `seal of any: its shapes hold
  no owner of the tag …`, `… no such word of string without an address`.
  So the checker takes no module that it refused before, and the eleven
  relaxations of the table above stay refused. A type that declares no
  shapes is checked as before.
- The rule of today moved, text unchanged, from `check/module.f.js` to
  [check/pack](../../../fjs/ir/check/pack/module.f.js). It is now the one
  module of the checker that imports the runtime's box and strings, and
  the one that step 3 deletes.

Evidence: every proof of `fjs/ir` passes with the shapes declared on the
production `Any` (1289), so no seal of the runtime or of a proof's
program that was taken is refused; the WASM of the benchmark programs
with the whole of L1 and the runtime linked is byte for byte the same on
both heaps, release and debug.

The printed form of a type lists its shapes after its parts (*review*),
a line for each pattern: `owner: 0xffff000000000003/0x7ff9000000000002`,
`free string: 0xffffffffffffffff/0x7ff0000000000008`. A reader of the text
sees what the veto reads; the text grants nothing. The texts pinned
today do not change, since they show L0's `Any` as an importer sees it,
which declares none.

Not done here, on purpose: an imported type's shapes are not read, since
only the module that defines a type seals it. So a declaration says
nothing at a link: the name of a type, the fit of two representations
and who may construct a value are each decided where they were, and
shapes add a check of a seal in the defining module alone.

## Step 6, `StringRep` as built (2026-12-24)

[`runtime/string/rep.f.js`](../../../fjs/ir/runtime/string/rep.f.js)
holds the layout of a long string's block as a record of term builders,
`StringRep`: the most units, the bytes of the length and of a unit, a new
string, the length and its store, the first unit, the bytes of a count
of units, a unit's address, a unit's load and store, and which bits are
a block or a static string. String's own heap functions are written with
it, and so are the sites of Containers (comparison of blocks, `put_text`,
`join_block`, the host's readers and `host_string`), BigInt
(`dec_string`, `dec_put`, the sign) and Number (its digits). The block's
type `0x40` is named in that module and in its proof, and in no
component.

Every exported term of the runtime's nine modules is the same term as
before (75 exports compared), so the emitted bytes are the same by
construction.

The record is a factory parameter. BigInt's and
Number's functions are `functionsOf(rep)`, Containers' holds are
`holdsOf(rep)`, and Any's modules that hold arrays or function values
are `modulesOf(rep)` of
[Containers](../../../fjs/ir/runtime/containers/module.f.js) and of
[Functions](../../../fjs/ir/runtime/functions/module.f.js). None of the
four imports the record: the stock modules are made in `stock.f.js` of
Containers and of Functions, the two places that pass String's own
record. No body was wrapped: a builder that needs the record takes it as
its first argument.

What Containers still knew of the layout is the record's now
(*review*, S1 to S3), and every stock term is the one it was:

- `block(b, held)`: the block that a read takes, a static string's from
  its bits and the heap's from the Heap's check.
- `writable(s)`: the address at which a string that `fresh` made is
  written. It is the term that the writing function's own check takes,
  the open of a string that the function's module defines, and no
  conversion of the record's own.
- `head(p, found)` and `begins(b, mask, head)`: the prefilter of a long
  key in `find_slot`. The contract: `begins` answers true for every
  string of the same units as the block that gave the head, so a string
  that it refuses is another one, and one that it takes may be another
  one too; its reads are inside the block of every string that the
  record admits. For the stock record the read is the first eight
  bytes, which are the block's own: the Heap gives a block in eights and
  never none, and a static block is a literal's that no short box holds,
  of three units at least.
- `alike(p, q)` and `before(p, q)`: equality and order of two blocks.
  What they rely on is the stock record's own business: the bytes before
  the units are the length's alone, the units are contiguous, and the
  loads of the last units stay inside them.

Typing says nothing of these, so they have a witness that runs
([`runtime/containers/proof.mjs`](../../../fjs/ir/runtime/containers/proof.mjs)):
31 texts, each as a new block and as a block that lies where a longer
string was, compared each with each by `===` and `<` against
JavaScript's own, and looked up as keys of an object whose keys are
blocks of 0, 1, 2, 3, 9 and 10 units. Blocks of fewer than three units
are ones that only the host makes. A head that always takes eight
bytes, an equality that skips the last unit and an order that puts the
longer of a prefix first each fail it.

The witness of the parameter: a second record, whose block has 8 bytes
before its units, another type, and its length alone for a head, gives
Any's modules that both stages type, with no change to a component, and
that differ from the stock ones in the 19 functions that make or read a
string's block by a builder that it changes, and in no other. It is a
witness of the parameter and of no more. It is no second provider: no
program runs on those modules, and String's own module, the claims'
block types, the hosts' readers of units and the emitters' literals are
not made for that record. A record of one-byte units is refused at
once, by `put_text`, whose unit from `String.unit` is a `u(16)`. Step 8
owes a provider that runs.

## Step 7, as built

The layout of a static string's block is declared, and no longer
spelled in the code that writes the data segment. A literal encoding
says `block: { header, length, unit }`: the bytes before the units, the
bytes of the count of units, which are the first of them, and the bytes
of one unit.
[`pipeline/literals`](../../../fjs/ir/pipeline/literals/module.f.js)
writes a block by them, low byte first. Any's encoding takes them from
String's record, `rep.header`, `rep.lengthBytes` and `rep.unit`, so a
static block and a block of the heap are one layout, read by the same
builders.

The header is the length alone, or 8 bytes of which a length of 4 is
the first and the other four are zero (*review*; the second form came
with step 8, for a slot of the provider's). The checker refuses every
other header, a length that is not 4 or 8 bytes and a unit that is not
1 or 2: nothing says what other bytes of a header would hold, so the
emitters lay out none but zeros. That is a limit of the
static literal encoding as it is today, and none of a record: a record
of strings may keep more in its header than the count, and then it has
no static block until the encoding can say those bytes. A proof pins the stock record to it: `rep.length` reads the four
bytes that `lengthBytes` says, and they are the whole header. An
encoding that reaches the checker with no `block`, as a declaration that
no type checked may, is refused there with the same words, and not where
the block is read.

A string is of UTF-16 units whatever a block's unit is. A literal with a
unit that the encoding's unit does not hold is no block: the type's
maker makes it at the start from its UTF-16 units, as every literal of a
type with no encoding is made. No stock literal goes that way, since the
stock unit is two bytes. The maker's units stand at an even byte of the
segment (*review*), also after a block of an odd count of bytes, so a
host may read them as units of two bytes where they lie; the segment
itself starts at an aligned address in both targets. The readers of
today need not that: the JavaScript host reads through a `DataView`, the
emitted C through `memcpy`, and the C host copies units with `memcpy`.
The stock segment is the same bytes, since a block is eight-aligned and
the maker's units were two bytes each.

### The hosts' format and a provider's units

The hosts read and write units two bytes each, low first, at
`host_units`, and write them so for `host_string`. That is the contract
of every host, named once as Any's `hostUnit`, and it is fixed (the
owner's decision of 2026-12-26; the other way was a width that the
program declares to each host). The JavaScript host takes the width from
there. (Sasha changed the reading half on 2026-12-28: a host reads units
of one byte where they lie so, see "The hosts read a narrow string where
it lies" below.) The C host's reader and writer are its own C, with `uint16_t`;
they are not derived, the emitted C asserts nothing of it, and their
agreement is what the C host's proofs run.

The contract is the hosts', and it is not what a provider keeps in its
blocks. A provider with blocks of one-byte units and a sound adapter to
the contract is one that composition is to admit. No adapter exists, so
the composition root refuses an Any whose static blocks have units of
another width than the hosts'. That refusal is a gate for the time
being, and no rule of composition.

What an adapter owes, both ways:

- **Out.** `host_units` answers an address at which the host reads
  `host_units_length` units of two bytes. A narrow block has no such
  bytes, so the provider widens it into storage of its own. It says
  whose that storage is and how long the address stays good, by the
  calls that a host really makes: the JavaScript reader calls
  `host_units` and then `host_units_length`, and reads the units after
  both, so an address that the next call into the program may undo is
  not enough. Either the address holds across the length's query and
  every other call that reads and changes nothing, or the reader asks
  the length first. It also says what a second read before the first is
  done finds, since a host that walks an object reads keys and values in
  turn and a function of the host may call the program again.
- **In.** `host_string` answers a fresh string of so many units, and the
  host then writes units of two bytes at its `host_units`, which is how
  the hosts admit every string (`deepAdmitOf` in JavaScript,
  `fjs_string` in C). A narrow block cannot take those writes, and the
  provider cannot choose a width before it has seen the units. So
  admission becomes a protocol with an end: the host writes into wide
  storage and then says that it is done, and the provider makes the
  string then, narrow where every unit fits and wide where one does not.
  Until that end the value is no string that the program may see.
- **Both targets.** The storage, its ownership and the end of a write
  are the same contract for the C host and the WebAssembly hosts; the C
  host holds a pointer into the memory where a JavaScript host holds a
  view, and neither may outlive a call that can move or reuse the
  storage.

Step 8 builds this with its provider and shows it in execution: narrow
storage, the wide fallback, admission from a host and the reading back.

### Where the layout is compared

An importer and the definition cannot differ in a linked program: the
program's own view of Any is L0's, which says no encoding, and
`linkAny` replaces it with the selected Any's definition, from which the
literals are then laid out. So there is one source. A program whose
view of Any does say an encoding is linked only where it is the selected
Any's, field for field, the three of `block` among them; otherwise the
linker refuses it (*review*). `shapes` go the same way: a program that
declares none is of any Any, and one that declares them is linked only
with an Any that declares the same owners, the same owners that a seal
makes and the same words with no address, in whatever order
(`sameShapes`; *review*). Interface binding compares signatures and the
makers' carriers, and no field of an encoding or of shapes.

The linker and the composition root run before the checker, so both
take an encoding that came with no `block`, past its type, without
reading it: the linker holds it for the same as no other, and the root
refuses the Any that declares it.

Witnesses: a block of one-byte units and an 8-byte length, with a wide
literal that goes to the maker at an even byte; the border of a byte,
`0xff` in a block and `0x100` with the maker; a lone surrogate of each
half; the checker's refusals, a header that is not the length and an
encoding with no block among them; the linker's refusals of each field
that differs; the root's refusal; the stock agreement of the encoding,
the record and the hosts' unit; and a program on WebAssembly
([`build/proof.mjs`](../../../fjs/ir/build/proof.mjs)) with seven long
literals, plain, not ASCII, at each side of the border of a byte, with a
lone high half, a lone low half and a pair, each compared by `===` and
`<` with strings that the host admits into the heap, the same text and
its neighbours, and read back by the host, with a key of the data read
from an object of the host's, each against JavaScript's own.

The nine short layouts are as they were: nothing of the short tags or
of `unitShift` changed. The emitted bytes are the same.

## Step 8, as designed (2026-12-26)

A second provider of strings, as the witness that the composition is
real. The design and its review are of 2026-12-26; this section says
what was accepted, and the code follows in parts.

- **Two forms of a long string** under the one variant, nibble, kind and
  block type: *narrow*, a length of 4 bytes, a slot of 4 and one byte
  for each unit, for a string whose units are all `0xff` at most, and
  *wide*, which is the stock layout. A narrow block of the heap has bit
  31 of its length word set; the word that is stored and the length are
  two things in every reader. Every static block is narrow and its
  length is unmarked; a literal with a wider unit is the maker's, and
  wide. The nine short layouts are the stock's.
- **Not canonical.** A wide block may hold units that all fit a byte: a
  string that a host admits is wide. So equality, order and keys are of
  units, across the forms. A narrow block is written only with units
  that are shown to fit; where that is not known, the result is wide.
- **The hosts' interface is the stock's**, function for function.
  `host_string` answers a wide block, which the host writes as it does
  today. `host_units` of a narrow block answers the units of its *twin*,
  a wide copy that the block owns, made at the first reading, whole
  before its address is kept in the slot, and released once with the
  block's last drop where the heap counts. A static block's twin is the
  program's for its whole run. A reader may so run out of memory, in
  this provider alone. No `host_string_done`. (This is the one point of
  the design that did not land: the hosts read a narrow block's own bytes
  instead, see "The hosts read a narrow string where it lies" below.)
- **One provider at the root** (R1a): the record, the claim, the
  encoding and the components come from one value, the root builds the
  components from it, and the block type that an allocation takes is the
  claim's, through one builder. No agreement rests on a label or on the
  identity of an object.
- **Order**: the header with a zero slot in the encoding; the record's
  builders, with the stock terms the same; the second record and
  String's factory; the provider at the root with its refusals; the
  hosts' exchange and the programs that run.

### Step 8, as built (2026-12-27)

Eight parts, each a commit of its own.

1. **The header with a zero slot.** The checker takes a header of 4 for
   a length of 4, and of 8 for a length of 4 or 8; the bytes past the
   length are written as zeros.
2. **Reading a string that one did not make.** The record gains
   `unitOf`, `copies` and `hostUnits`; Containers' `put_text` and
   `host_units` and String's unit readers go through them. The builders
   of addresses (`first`, `unitAt`, `load`, `store`, `bytes`, `unit`)
   are of a block that `fresh` made. String's module of the heap is a
   factory, `withHeapOf(rep, made)`.
3. **The second record**,
   [`runtime/string/narrow`](../../../fjs/ir/runtime/string/narrow/module.f.js).
   The mark is the other way round than the design said: bit 31 of the
   word says *wide*. A reader that has a block's address alone, as the
   comparisons and the unit reader have, could not tell an unmarked
   static narrow block from an unmarked wide one of the heap; so the
   unmarked block is the narrow one, static or of the heap, and only a
   block of the heap is marked. `concat` and `substring` read the units
   that they are to write and make a narrow block where all fit, so what
   the program makes with them is canonical; Number's, BigInt's and
   `join`'s results are wide, since `fresh` is (`join`'s no more, see
   "The narrow form made fast" below). A byte is stored through
   `Memory.store8`, which takes a `u(8)`, after a test that the unit is
   one, so the checker itself refuses a narrow store with no test.
4. **The root chooses by a name.** `compose(options)` takes `strings:
   'stock' | 'narrow'` and no module, record or claim; it builds Any's
   module and String's from the one record of the choice, so a
   composition of two records is not one that it answers. What it checks
   of its components is `fitting`, which proofs call with components put
   together by hand: String defines the same type `any` as Any does, its
   literal encoding with the static block and its shapes among the
   parts, so a String of one record with an Any of another is refused.
   Every block of a long string is allocated through one builder,
   `allocated`, which takes the type that String claims.
5. **The Heap is the stock one.** A block of a string holds no owner.
   As first built, and as ChatGPT reviewed it, a narrow block owned a
   wide copy of its units that the hosts read, and the Heap learned that
   link; neither landed (see "The hosts read a narrow string where it
   lies" below).
6. **The root takes its own compositions alone.** What the parts declare
   of each other may be changed together, such as a function's body with
   its declarations left as they were. So `fitting` ends by asking that
   the selected parts are, part for part, those of one composition that
   `components` builds.
7. **The hosts read the units of either form where they lie.**
   `host_string(len)` makes a wide block, and `host_units` answers the
   address of the units, whose width the address tells.
8. **Whole programs.** `build --strings narrow` composes a program with
   the narrow strings. A literal with a unit that fits no byte could not
   be the maker's on the C host, which has no maker: an encoding's
   static block may name a wide layout beside its own (`block.wide`,
   with the bit `mark` of the count's word), and such a literal lies
   there, as a wide block of the heap does. This goes past the design,
   which had every static block narrow; the discriminator is the same
   bit. The checker holds the wide layout to the block's rules, with
   wider units, a count of as many bytes and a mark of one bit, and the
   linker and the root compare it with the rest of the encoding. The
   stock encoding names none.

What runs, and where. On the engine, at the level of the modules
([`narrow/proof.mjs`](../../../fjs/ir/runtime/string/narrow/proof.mjs)):
the forms, their units, comparisons and keys, and the hosts' reading of
both forms, static ones too, with no block more. On whole programs
([`build/proof.mjs`](../../../fjs/ir/build/proof.mjs)): the literals at
the border of a byte and the lone surrogates against 45 admitted
strings, on WASM, and the small CLI on C, each with the stock strings,
with the narrow ones, and with the narrow ones and the runtime's tests
kept; and on WASM a caught throw after a host function read a static
narrow literal inside the abandoned call.

Not run: a caught throw in a program on the C host (see the limit
below); the debug heaps under a whole program, which `build` does not
select, so their recovery is shown at the level of the modules.

### After the review of the build (2026-12-27)

ChatGPT took the direction and asked for five things. The first was of
the link by which a narrow block held its wide copy, and went with it.

**The root takes its own compositions alone (F1, A-3, A-4).** A
`host_units` of another body under unchanged declarations agreed with
the other parts and passed. `fitting` keeps its checks, which say why,
and ends with one more: the selected Any's module, String's, the Heap,
the claims and what Any requires of the Heap are, part for part, those
of one of the compositions that `components` builds (two strings,
checked or not, paged or not, for copies or not). So `provided` cannot
make a composition that `compose` would not, and a narrow record cannot
go with the stock `host_units`, which was the condition on taking the
unit gate away. This compares modules as they are when it is asked; the
modules are values that nothing changes after they are built, which is
assumed and not enforced. It is a check of compatibility, and no sandbox
against JavaScript that would change an object after the root took it.
The same definition of `any` includes its copy variants.

**Exact counts, and a most count (F2).** The count's word of a static
block is written from a bigint, byte by byte: with a count of 8 bytes
and the mark `1 << 63`, `Number` rounded it. An encoding's block now
says `most`, the most units of a string of its provider, which Any
takes from the strings' record (`StringRep.most`), so the serializer's
bound is the provider's and not the word's: a longer literal is the
maker's. The checker takes `most` within the count's word and below a
wide block's mark.

**Declarations that came malformed (F3).** The review asked that a wide
layout that is null, a block that is missing and a `most` that is
missing be told and not thrown on, and the rules that read them did so.
At landing those paths went: the types say that an encoding has its
block and the block its `most`, and the code that the checker takes is
typed, so the checker's layout rules, `sameBlock` and the root's
comparison read them as their types give them, as the review of step 7
settled for the block.

**What runs now (F4).** On whole programs on WASM, in
the three builds: a host function that reads two strings, calls the
program again, which makes long strings that the memory grows for, and
then the outer call's answer, in which the host reads the same two
strings again. On the C host, in the three builds and each compiler,
against Node: [`texts.f.js`](../../../fjs/ir/c/host/texts.f.js), with
literals of both forms, a letter past Latin-1 and a lone surrogate of
each half, strings made of them and of admitted arguments, each one's
units, `===`, `<` and a property's key across the forms, and each text
read by the host twice. The most count and the mark are shown with
forged words and with a small `most`, with no block of that size.

A limit of the C host: it ends the run at a throw that the program does
not catch, and it has no host function that throws into a program that
goes on, so a recovery after a caught throw is not a thing that a C
program shows. It is shown on WASM and at the level of the modules.

What is trusted, and not checked: that a record's builders agree with
each other and with its `staticBlock`, and that `hostUnits` answers an
address that tells the width of the units there. The programs that run
show it, and no caller can change it, since the root takes its own
records alone.

### The hosts read a narrow string where it lies (2026-12-28)

The first contract of the hosts had units of two bytes alone. So, as
step 8 was first built and reviewed, a narrow string that a host read got
a wide copy of its units, kept in a slot of its block for as long as the
string lived. The Heap had to know that link: it gave the copy up with
the string, counted it after a caught throw, checked and wrote the slot
itself (`adopt`, with a mark of its own and a rule in the checker), and
held a static string's copy by a root. Such a string took 3 bytes for a
unit after the read, and a reader allocated, which the contract says that
none does. None of that landed.

A host reads the units where they lie, of one byte or of two
([host-contract.md](./host-contract.md), R9). A block lies at a multiple
of 8 on every heap and in the static data. A narrow one's units start
after 8 bytes, so at a multiple of 8, and a wide one's after 4, so 4 past
one, and the address that `host_units` answers tells the width. It is a
rule of the layout, which the Heap's interface and the literals' segment
promise, and no property of where an allocator happens to place a block.
A query of the width would be one more function of the interface and one
more call for each string.

- The stock strings answer what they did, and their programs are the same
  bytes but for the C host's own files.
- The narrow header keeps its 8 bytes. The 4 after the count hold
  nothing, and put the units in their place.
- The Heap, `copies.c` and the checker's rules of ownership are as they
  were before step 8.
- A WebAssembly module with narrow strings adds a fourth number to its
  `fjs.layout`, so a host that knows units of two bytes alone refuses it
  when it loads it, and does not misread a string.

The other way that was measured keeps units of two bytes and has the
host say when it has read, so that the copy goes at once. It takes as
little memory, copies at each read, and keeps all of that machinery.

Measured on a C program that writes 3,000 texts of 32k units to a file
and keeps them all: its peak is 113 MB, against 209 with the stock
strings. With the wide copy it was 309.

### The narrow form made fast (2026-12-28)

As built for step 8, the narrow strings were a witness: they compared
and copied unit by unit, and `join` always made a wide block. Measured,
that cost up to 27 times the stock's time on long strings, and saved 3%
of the peak memory of the compiler's own build, since the strings alive
at the peak are large joined texts. After step 8 was closed, and with
the stock terms unchanged:

- **Comparisons.** Two blocks with the same first word have the same
  count and the same form, so `alike` compares their bytes eight at a
  time, and the last eight over some that were read, so no load passes
  the units. `before` passes over the same bytes of two blocks of one
  form eight at a time. Blocks of two forms are read unit by unit, as
  before.
- **Copies.** `concat` and `substring` copy a block of the form that
  they write with one `copy`. A narrow block and a short box of 7-bit
  or 6-bit units need no reading to tell that they fit a byte.
- **`join`.** A record may have a second form, `thin`, that takes less
  room and does not hold every string: how its block is made and
  written (`StringForm`, a part of the record that the record itself
  is one of), and `fits`, which tells whether a string's units all fit.
  Containers builds `put_text` and `join_block` from a form, once for
  the record and once for `thin`; `join_fit` reads the items first and
  picks. The stock record has no `thin`, and Containers no function
  more for it.

A narrow store is still the one checked store: every byte goes through
the test that the unit is one, or is copied from a narrow block. What
stays wide: a string that the host admits, and Number's and BigInt's
digits.

Measured on 2026-12-28, with the hosts reading a string where it lies,
each pair of programs from one source and side by side. The compiler's
own build by the C program (gcc, link-time optimization, one core, three
runs of each, the same output) takes 237 s of processor time with the
stock strings and 240 with the narrow ones, by the medians, and the runs
of one program differ by 9 s. Its peak is 1,503 MB and 1,199. On loads of
one operation each in C, over Latin texts, the time is 0.6 to 1.1 of the
stock's: long comparisons 0.7, `join` 1.1, building many short texts
1.1. Over texts with a unit past a byte it is 0.9 to 1.3, `concat` of
short texts the slowest. The build takes the narrow
strings where its arguments do not say, and `--strings stock` asks for
the stock ones, whose output is unchanged; a composition made without the
build command (`compose({})`) stays stock. What a program holds after a
host read it costs nothing more: a C program that wrote 3,000 texts of
32k units and kept them peaked at 111 MB, and at 205 MB with the stock
strings. What the default costs is about 6.5 KB more of runtime in a
program, and in WebAssembly on V8 (medians of three runs, Latin texts)
time where strings are short or joined: `join` 1.2 of the stock's, `+` of
short texts 1.2, building many short texts that stay 1.4, against 0.7 for
long comparisons and for a kept long text 0.6.

## Step 5, as built in part

Each component states its claim once, in a module of its own that
imports no other component: `claim.f.js` of
[String](../../../fjs/ir/runtime/string/claim.f.js),
[BigInt](../../../fjs/ir/runtime/bigint/claim.f.js),
[Containers](../../../fjs/ir/runtime/containers/claim.f.js) (two, an
array's and an object's) and
[Functions](../../../fjs/ir/runtime/functions/claim.f.js). A claim is
of one variant: its words without an address, and its block, which is
the kind nibble of a reference, the kind that the host reads and the
type that `alloc` takes.
[`runtime/claims`](../../../fjs/ir/runtime/claims/module.f.js) gathers
them: `clash` refuses two claims of one variant, nibble, kind or block
type, `shapesOf` gives the type's `shapes`, and `pairsOf` the nibbles
with their kinds.

Any declares `shapesOf` of the five stock claims and spells no pattern
of a component. A first form of this step made the five claimed
nibbles the type's `owners`, which was wrong: `dup` and `drop` count
every dynamic reference, a function of the host's (nibble 8) among
them, so a pattern of `free` was no longer kept apart from those. The
declaration now says two things apart. `owners` is what the type
counts, one pattern, the mask and the value of `isRef`, which Any
declares itself beside its `dup` and `drop`. `made` is what a seal may
make of a new owner, the five claimed nibbles, each inside the owner's
pattern, which the checker asks of a declaration. A new owner of the
host's nibble, of an unclaimed one or of a static reference is refused,
and so is a component that claims a nibble of the host's. The boxes `IR_BIGINT`, `IR_ARRAY`, `IR_OBJECT` and
`IR_FUNCTION`, the four block types and the three lists of nibbles are
read from the claims.

The composition root checks the claims against the Any that was
selected, before `Heap.type_of`, and builds no declaration of its own
(*review*): `unfit` refuses a claim that is none of the type's
(`invalid`: its variant is one of Any's, also where it claims no word
and no block; its nibble is 0 to 15; its kind is the variant's place
among Any's, which the host reads; its block type has that kind in its
high nibble), claims that clash, and a list whose `made` and `free` are
not the very ones that the selected Any declares. So a list that is
sound among its own claims and is not Any's is refused, and there is one
source: the list that Any was written from. Until a component is chosen
at the root, that is the stock list.

A kind that has blocks is 15 at most, since it is a nibble of the
block's type. That rule of the type is read from its two owners, and a
proof pins both: the Heap's `alloc` takes a type of 8 bits, and a
checked Any takes a reference where the high nibble of the type that
the debug Heap answers is the kind of the reference's nibble. No host
reads a block's type.

Open, and owed before the root may choose a provider (R1a): the same
`made` and `free` do not make the same claims, since a block type of
`0x51` for `0x50` changes neither. Today each component hands `alloc`
the type of its own claim, and Any's dispatch is written from the same
list, so they agree by construction; a root that chooses has to
establish that of the whole claims, the chosen implementation, its
dispatch and its block types.

What Any counts is its own provider's to keep: `owners` is the mask and
the value of `isRef`, and the bodies of `isRef`, `dup` and `drop` of
both of Any's modules are pinned by a proof. `dup` and `drop` do
nothing to a word that `isRef` refuses; of the words that it takes, a
reference of a claimed nibble is counted through the Heap, and every
other one, a function of the host's, through the host's `Ref`. A static
string has the sign bit that no dynamic reference has, so nothing
counts it.

Every exported term of the runtime's nine modules is the same term as
before, and the definitions differ only in `shapes`.

Not built: `box` is not split, so it still names `IR_STRING`,
`STATIC_STRING` and `SHORT_BIGINT`, and Any's `kind` classifier and the
literal encoding are written by hand, not built from the claims. The
root checks the stock list, and Any declares the same list: a
component is not yet chosen there, so the list is not yet a parameter
of Any.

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

Where each stands on 2026-12-28.
Review of a design or an earlier revision is not a landing decision.

| Step | Code | Review (ChatGPT) | Owed |
| --- | --- | --- | --- |
| 1 | merged, #4949 | pass | nothing |
| 2, evaluator | merged, #4971 | pass | nothing |
| 2, in the checker | merged, #5006 | pass | nothing |
| 3 | not started | gated | the classified table of the eleven relaxations; BigInt's one constructor and its proof; every path that makes a short bigint; evidence after lifetime and linker inlining |
| 4 | not started | gated | the audit of brands on the tree that it starts from; the nine short-string layouts byte for byte |
| 5 | merged in part, #5027, as described above | pass | `box` split; `kind` and the literal encoding from claims |
| 6 | merged, #5041 | pass | nothing |
| 7 | merged, #5049 | pass | nothing |
| 8 | merged, #5060, #5065, #5084 | pass: architecture, F1 to F4 closed; the hosts' reading of narrow units in place, the narrow form made fast and the default accepted on 2026-12-28 | nothing; the narrow strings are the default of `build` |

The hosts read one or two bytes per UTF-16 unit directly, with no
retained wide copy. See [the task](../../../fjs/ir/todo/one-byte-strings.md).
Step 8 does not discharge the independent gates of steps 3–4.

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
