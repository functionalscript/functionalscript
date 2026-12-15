# V3 · Composition obligations

The architecture approval already lives in
[direction.md](https://github.com/functionalscript/functionalscript/blob/677a51666d2d85930d1186df2953e07338b9bf01/doc/sasha-gil/ir/direction.md)
on [#4608](https://github.com/functionalscript/functionalscript/pull/4608),
at `677a51666d2d85930d1186df2953e07338b9bf01`. That note is the
architecture contract: recommendation B, sealed types, `match` and
lifetime, deferred first-class packed and encoded types, a
composition-private bridge, no public carrier projection for ordinary
clients, and no production `Any` migration or weaker String and BigInt
checks. The exact contract, privacy mechanism, verification obligation
and production implementation stay open there.

This note does not restate that contract, and it does not author the
bridge design. ChatGPT owns the composition-private bridge design
under direction B. The
[N4 preliminary crossing audit](https://github.com/functionalscript/functionalscript/blob/9fc6f81ddd525fa4e2762799c810d1c280c8581f/doc/sasha-gil/ir/nanbox-classifier.md)
keeps three contracts apart: static representation compatibility,
resource-domain compatibility, and semantic conversion. This note
records the experiment obligations against the
[V3 independent-provider experiment](./representation-v3.md). The
isolated V3 tree is [#4618](https://github.com/functionalscript/functionalscript/pull/4618)
at `dfb9548db63d27fc591112f8d1dd02a52a1d9223`. The earlier measurement
head remains `84ff4bfb0d1d96ba9c60dd9016a7976924a86d09`.

## What is checked

These facts are the composition obligations for the next experiment.
A later experiment has to show a checker, composition helper, or
equivalent static gate for each row. The V3 proofs already refuse
several of them with today's IR and the V2 disjointness helper; they
are listed here as obligations, not as claims that a generic IR
checker already owns them.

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
  rule. A composition bridge may not hand every importer a cast from
  words to packets.
- **Ownership.** Whether a value is copyable, counted, borrowed, or
  live, and who must release it. V3 packets are uncounted. No fact
  about an owner, borrow, address, or release follows from a kind test,
  a bit mask, or classifier agreement. Lifetime analysis and the owned
  checker remain the authority for those facts.

Hiding `bits` does not prove validity. A valid layout does not confer
construction authority. A sealed packet does not prove liveness.

## Limits the next experiment must keep

The bridge design stays with ChatGPT. These limits are the owner's
direction B and the N4 audit. They are not a second bridge contract.

- The ordinary IR client interface has no public `bits` or equivalent
  word export. Ordinary clients do not gain an unchecked cast or a
  public carrier projection.
- An authorized bridge preserves the carrier and the ownership
  obligations of the selected providers. It does not implicitly
  allocate, copy graphs, admit a value from another instance, or
  recover from an exception.
- Resource-domain compatibility is separate from nominal identity and
  from equality of bits. The near-term B experiment does not take on
  the resource protocol or direction C. The host-function protocol
  remains a later witness for C.
- Authority survives linking and inlining. A client still cannot obtain
  the word bridge, and a composition still cannot reseal a foreign word
  as a different provider.
- Disjointness, identity, and defining-module seal checks stay checked
  obligations. The bridge does not replace them.
- Today's import interface does not enforce this privacy. The
  experiment has to show that an ordinary client cannot import the
  private bridge.

V3 today still exports `bits`: Wire imports `PacketA.bits` and
`PacketB.bits`, and those are the only WASM imports. The words survive
unchanged. That measurement stays valid evidence about cost. It is not
the visibility rule going forward.

## What this experiment does not authorize

The generic checker, production `Any`, String packs, and BigInt signs
stay outside this step. The holds on those checks are the ones
`direction.md` records on #4608. Resource-protocol work and direction
C stay outside this near-term B experiment. This experiment does not
change the production checker.

## Open items

These remain open. The bridge design, including the privacy mechanism
and the descriptor fields, stays with ChatGPT. This branch does not
choose them.

- Negative proofs that an ordinary client, a second provider, and a
  WASM `i32` caller cannot use the private bridge as an unchecked cast.
- When, if ever, production `Any` or the String and BigInt checker
  tables move. That needs a separate owner decision and negative
  proofs at least as strong as today's checks.

The follow-on task is
[composition-private bridge](../../../fjs/ir/todo/composition-private-bridge.md).
