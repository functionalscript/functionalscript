# V3 · Composition decision B

Sasha Gil recorded this decision on 2026-12-14 against the
[V3 independent-provider experiment](./representation-v3.md) at
`84ff4bfb0d1d96ba9c60dd9016a7976924a86d09`. The experiment asked whether
to pursue recommendation B and whether a word bridge may stay on the
provider ABI. [#4608](https://github.com/functionalscript/functionalscript/pull/4608)
records the same direction on `chatgpt/ir-architecture-refresh`. This
record is the owner's answer, including the checked-versus-trusted split
and the bridge constraints. The exact descriptor fields, privacy
mechanism, and production implementation stay open.

## Decision

Pursue recommendation B: minimal generic representation and authority
descriptors for checkable static composition.

Keep the existing sealed types, `match`, and lifetime analysis.
First-class packed and encoded types stay deferred. No witness in V1–V3
requires them.

The next experiment is a composition-private bridge. The ordinary IR
client interface does not expose public `bits`. The bridge is not a
universal unchecked cast.

Until a separate decision:

- production `Any` stays unmigrated
- the generic checker stays unchanged
- existing String and BigInt checks stay at their current strength

## What is checked

These facts are the composition contract. A later experiment has to
show a checker, composition helper, or equivalent static gate for each
row. The V3 proofs already refuse several of them with today's IR and
the V2 disjointness helper; they are listed here as obligations, not as
claims that a generic IR checker already owns them.

| Obligation | Meaning | V3 evidence |
| --- | --- | --- |
| Carrier | The selected providers agree on a well-formed physical carrier of equal width. A 32-bit envelope and a 64-bit envelope are refused together. | V2 disjointness helper refuses overlapping or mismatched layouts, including a shorter overlapping prefix. IR alone has no envelope declaration. |
| Identity | Each provider keeps its own nominal type. The same physical definition under two module names is still two types. A provider name is a lookup key. | IR refuses returning `PacketB.Packet` as `PacketA.Packet` even with the same variant and carrier. Exact tuple comparison pins name, variant, and field split. |
| Disjointness | Selected layouts cannot be satisfied by one common word. One conflicting bit fixed by both masks is enough. Absence of a conflict is a refusal, even if an unstated semantic invariant would have excluded overlap. | V2 helper refuses overlap. The helper is an experimental composition check, not a generic IR guarantee. |
| Authorized conversion | Only the defining module may seal or unseal its packet. A later composition step may convert an admitted provider value into the composition type through a named, selected bridge. Ordinary clients convert by calling the provider's typed operations. | Defining-module authority refuses an outside client or `PacketB` sealing `PacketA`. IR refuses a raw integer in place of a nominal argument. A typed match may project after narrowing. |

Authorized conversion is a typed operation between selected nominal
types. It is not a license to treat an arbitrary word as any packet.

## What remains a trusted provider-implementation contract

These facts are not established by carrier checks, identity, disjointness,
or an authorized conversion.

- The selected module graph, the ABI binding to that implementation, and
  legitimate calls at the external WASM boundary.
- Truth of a provider's constructor, `kind`, seal, and bridge: a provider
  can seal a B word as A, and Wire can claim B for an A word. Both pass
  today's IR check.
- That declared metadata authenticates code. Metadata describes the
  selected definitions. It does not prove the bodies behind them.
- That a WASM `i32` caller supplied a valid packet. The carrier at the
  ABI is an integer.
- That a provider implements the declared field domains, prefix, and
  classifier. A matching tag cannot confer provenance.

A later opaque production version would still need restricted bridge
access and checked generation or verification of the bodies behind the
declared contract. More descriptors alone cannot prove arbitrary
implementation code.

## Four facts that stay separate

Privacy, validity, construction authority, and ownership are distinct.
A mechanism that settles one of them does not settle the others.

- **Privacy.** Who may observe or call the word bridge. Ordinary IR
  clients of a provider do not import `bits`. Composition may use a
  private bridge for the selected providers only.
- **Validity.** Whether a word is a legitimate instance of a selected
  layout. A kind test is total on an admitted union only. Treating a
  non-A word as B is a classifier on admitted inputs, not a raw-word
  validator.
- **Construction authority.** Who may introduce a sealed value of a
  nominal type. Defining-module seal and unseal are the current IR
  rule. Composition may generate a bridge; it may not hand every
  importer a cast from words to packets.
- **Ownership.** Whether a value is copyable, counted, borrowed, or
  live, and who must release it. V3 packets are uncounted. No fact
  about an owner, borrow, address, or release follows from a kind test,
  a bit mask, or classifier agreement. Lifetime analysis and the owned
  checker remain the authority for those facts.

Hiding `bits` does not prove validity. A valid layout does not confer
construction authority. A sealed packet does not prove liveness.

## Bridge constraints

The next experiment implements a composition-private bridge under these
constraints.

1. The ordinary IR client interface of a provider has no public `bits`
   (or equivalent word export). Clients use the provider's typed
   constructor, match, and projections.
2. The bridge exists only for the composition that selected the
   providers. It is generated or admitted from that same selection, or
   checked against it.
3. Each selected provider has its own authorized conversion. The bridge
   is not one function that accepts any word and returns any nominal
   type.
4. The conversion preserves the source nominal type. A `PacketA` value
   becomes the composition type as A. It is refused as B.
5. Authority survives linking and inlining. After those passes, a client
   still cannot obtain the word bridge, and a composition still cannot
   reseal a foreign word as a different provider.
6. The bridge does not replace disjointness, identity, or defining-module
   seal checks. Those remain checked obligations.
7. The bridge does not confer ownership, copy, or lifetime facts.
8. Today's import interface does not enforce this privacy. The
   experiment has to name the mechanism and show the refusal of an
   ordinary client import of the bridge.

V3 today is the opposite of constraint 1: Wire imports `PacketA.bits`
and `PacketB.bits`, and those are the only WASM imports. The words
survive unchanged. That measurement stays valid evidence about cost. It
is not the visibility rule going forward.

## What this decision does not change

The generic checker, production `Any`, String packs, and BigInt signs
are outside this step. The specialized String and BigInt checks stay
until equivalent negative proofs exist. A descriptor that claims
copyability does not replace address-free evidence. Production host
stabilization still precedes further runtime migration, as
[direction.md](./direction.md) records.

## Open items

These remain undecided. The next experiment may propose them. It does
not ship them as production IR.

- Exact descriptor fields: nominal key, authoritative provider,
  carrier, conservative mask and value cubes, permitted introduction
  and projection.
- The privacy mechanism: generated composition module, linker-only
  import, or another checkable restriction. The current import
  interface is the baseline that fails this test.
- How generated constructors, classifiers, and the bridge are checked
  against the selected descriptors.
- Linking rules if one emitted module later holds more than one
  private defining authority. Today's specialized linker merges runtime
  modules; V3 emits three modules and binds two WASM instances.
- Whether a provider implementation may still expose `bits` on a
  composition-only interface that ordinary clients cannot import.
- Negative proofs that an ordinary client, a second provider, and a
  WASM `i32` caller cannot use the private bridge as an unchecked cast.
- When, if ever, production `Any` or the String and BigInt checker
  tables move. That needs a separate owner decision and negative
  proofs at least as strong as today's checks.

The follow-on task is
[composition-private bridge](../../../fjs/ir/todo/composition-private-bridge.md).
