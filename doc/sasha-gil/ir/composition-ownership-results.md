# Ownership across the B1 boundary: O1 and O2 results

Follow-up to the [B1 results](composition-private-bridge-results.md).
B1 answers who may compose the representations; this note answers how
values and owners cross the composition. Experimental code. O1 needs
no IR change; O2 needs one checker rule, `release` of a linear type in
its defining module (below), and no linker, emitter or runtime change.
V3's packet modules and their linear types are unchanged: O1 and O2 are
variants built next to them, not edits of them.

Code: [fjs/ir/ownership-b1](../../../fjs/ir/ownership-b1/module.f.js).
The B1 gate and loader ([fjs/ir/bridge-b1](../../../fjs/ir/bridge-b1/module.f.js))
are reused; the only change there is `interfaceOf`, which now shows a
counted type's hooks (below), and the export check, which counts a name
that is both public and bridge once.

## Running it

```
node --test --test-name-pattern=b1 fjs/emergent_testing/js-only.mjs
cd fjs/ir && npm start test && npm start cov node
```

The first runs the host proofs (WebAssembly execution), the second the
FJS proofs under fjs/ir, with 100% coverage of every `module.f.js`
there.

## O1: copyable packets

Each packet type (PacketA, PacketB, Wire) becomes counted, with every
variant copy. Its `dup` gives the bits back and its `drop` does nothing.
Both are exported by the module, and the interfaces show them typed,
`dup(v: T) -> T` and `drop(own v: T) -> unit`, as an interface declares
a counted type's hooks (`testlib.f.js`, `cnt`), while the module's own
bodies work on the carrier's bits (types.ts, `Defines`).

- **Minimal existing mechanism.** An uncounted sealed type cannot be
  copy: the checker refuses it, `names copy variants, and only a counted
  type has them` (F `uncountedCopy`). Counted with all variants copy is
  the smallest form the IR accepts.
- **No-op hooks.** A packet is a pure word: its bits are its value and it
  holds no resource, so identity `dup` and empty `drop` are exact. This
  is not true of a packet that owns memory; such a type is out of scope.
- **Interfaces agree with the providers.** Every hook an interface names
  is a function the provider exports, at the same WASM type. `interfaceOf`
  refuses an interface that omits a counted type's hooks (F
  `throw.hooksOmitted`), and B1b's gate still checks that each registry
  interface equals what its module exports (F `copyGate`).
- **Lifetime adds no imports.** A copy value is plain, so the lifetime
  pass writes no hook call. The emitted imports are, before and after
  inlining (F `copyRoundTrip`, H `copyImports`): Wire `PacketA.bits`,
  `PacketB.bits`; client `PacketA.make`, `PacketB.make`, `Wire.injectA`,
  `Wire.injectB`, `Wire.read`. No module imports `dup` or `drop`.
- **Owned stage, inlined and not.** The client's round trips pass both
  pipelines. B1's refusals hold: the bridge is not public, a client may
  not seal or unseal a packet, and the V3 registry still refuses the
  same client (F `copyKeepsB1`).
- **Execution through B1b's published boundary** (H `copyRoundTrip`).
  `validated(copyRegistry, inlined)` publishes only `C.roundA`,
  `C.roundB`, `C.twice`. The external caller passes numbers and gets
  numbers. Both providers at zero, interior and maximal fields give the
  low field back; one copy used twice (`twice`) gives `2 * y`. The
  client masks its own integers into the provider's domain before
  `make`. The harness never calls a provider or Wire instance.

## O2: consuming injection, packets stay linear

The packets stay linear: no `dup`, no `drop`, no copy variant. The
interfaces take an owner and give one: the provider's bridge
`bits(own v: Packet) -> u32`, Wire's `injectA(own v: PacketA) -> Wire`,
`injectB(own v: PacketB) -> Wire`, and a terminal
`take(own w: Wire) -> u16`.

**The rule it needed** (Sasha approved it, 2026-12-15; a separate
commit in the same PR): the module that defines a linear type may write
`release(v)` of an owned value of that type, anywhere a value is used.
`release` takes the owner over, as an `own` argument does, and gives the
carrier's bits. Before, only the lifetime pass wrote `release`, as the
argument of a counted type's `drop` or in a slot's store, so nothing
could end a linear owner: `unseal` lends, and a type has both hooks or
none. The change is in the plain checker (`releaseType` in
[check](../../../fjs/ir/check/module.f.js)); the lifetime pass and the
owned check already treated `release` as taking its operand over, and
the emitter already wrote it, so neither changed.

What the rule does not allow (check `linearRelease`, F `releaseLimits`):

- a `release` of a counted type, written by the module: its bits hold
  what its `drop` gives back, so only the pass releases it, as before;
- a `release` of an imported type, of bits, or with other than one
  operand;
- a `release` of a borrow: refused by the owned check (`release: v is
  borrowed`) and, before that, by the lifetime pass, which would need a
  copy of a linear value;
- two ends, or a use after the end: refused by the lifetime pass, and by
  the owned check where written by hand (`v is used after it was
  consumed`). A read before the end lends, and passes.

String, BigInt and Any are counted, so none of their checks changed.

**Adversarial matrix** (`release.proof.f.js`, `paths`; Sasha's pick,
2026-12-15). Each case runs through the lifetime pass, plain and after
inlining, and, where the pass refuses, through the owned check written
by hand. Accepted: both arms of a `match` or an `if` end the owner, a
loop hands its owned parameter on or ends it, an inlined single end, a
trap. Refused by both: one arm leaves the owner, a `br` out with a live
owner, a leftover loop parameter, a product's field (a borrow), an arm's
name (a borrow), an inlined double end. No hole found in the rule.

Two limits of the lifetime pass, not of the rule, and the same for a
move into an `own` parameter: it lends an outer local inside a `block`
or `loop`, so an owner is ended outside them; and a call that reads an
owner and takes it over in the same argument list is refused (bind the
read first). The owned check accepts both.

**Static consumption, not disposal.** `release` ends an owner in the
type system and gives plain bits; it frees nothing. The defining module
is trusted with those bits: it may discard them, or seal them twice and
so make two owners of one value (both witnessed in `review`). For pure
packets nothing is lost. For a type whose bits hold a resource, the
definer must implement the disposal or transfer, and the rule proves no
conservation of it. So pure-packet O2 does not establish R1 (#4650,
ledger-backed providers).

The review's extension (`review`): an arm's alias does not outlive its
operand (owned check: `x is used after v, which it borrows, was
consumed`), and the pass refuses ending the operand in an arm that names
it; a join where each branch ends the owner its own way passes, one where
a branch keeps it is refused; a call's result is ended, refused when left
over, or refused when read unbound; a counted type's `release` stays
refused, also behind an inline hint, and so does one of a copy variant.
Inlining is within one module, so it carries no `release` across an
authority boundary: an inlined O2 client still calls `Wire.take`
(F `consumingClient`).

One finding outside the rule: the owned check treats a throw as a trap,
so an owner left alive at a throw is accepted when the owned stage is
written by hand. The lifetime pass does drop there; the check does not
verify it. PR #4664 closes this gap: the check refuses an owner still
alive at a call that answers `never`.

Results:

- **Bodies.** Provider `bits(own v) = release(v)`. Wire's injections
  move the owner into the consuming `bits` and seal the word; `take`
  reads the low field with V3's `read`, then ends the owner with
  `release`. No dup or drop is written anywhere (F `consumingBridge`).
- **Client contract, normal path** (F `consumingClient`): the round trip
  passes both pipelines. Refused: use after a consuming injection, two
  injections of one packet, a live Wire owner left over, a foreign
  packet, and a client `seal`, `unseal` or `release` of a provider's
  packet.
- **Trap semantics.** A trap abandons every owner, so a client that
  traps with a live Wire owner passes. Ownership is checked on the normal
  path only, as everywhere in the IR.
- **Through B1b** (F `consumingGate`, H `ownRoundTrip`, `ownImports`).
  The O2 registry passes the gate; `validated(ownRegistry, inlined)`
  publishes only `C.roundA` and `C.roundB`. Both providers at zero,
  interior and maximal fields give the low field back, plain and
  inlined, in WebAssembly. WASM imports: providers none; Wire
  `PacketA.bits`, `PacketB.bits`; client `PacketA.make`, `PacketB.make`,
  `Wire.injectA`, `Wire.injectB`, `Wire.take`. Exports: providers
  `make`, `bits`; Wire `injectA`, `injectB`, `take`.

## O1 and O2 compared

| | O1 copyable packets | O2 consuming injection |
| --- | --- | --- |
| Value semantics | A packet is a value: copied freely, used any number of times (`twice`). | A packet is used once; each owner is consumed exactly once. |
| Ownership semantics | No owner: copy values are plain. Single use is not enforced. | Linear owners, moved through `own` parameters; single use is enforced on the normal path. |
| Provider interface | `make`, plus typed `dup`, `drop`; bridge `bits`, `dup`, `drop`; type counted, all variants copy. | `make`; bridge `bits(own v)`; type as V3, linear. |
| Bridge signature | V3's `bits(v)`, borrowed. | `bits(own v) -> u32`, consuming. |
| Lifetime operations | None written; hooks are never imported or called. | None written by the pass; the module ends each owner with `release` (new rule). |
| WASM imports and exports | Wire imports `PacketA.bits`, `PacketB.bits`; client imports `make` ×2, `injectA`, `injectB`, `read`. Providers and Wire also export `dup`, `drop`. | Wire imports `PacketA.bits`, `PacketB.bits`; client imports `make` ×2, `injectA`, `injectB`, `take`. No hook exported. |
| Round-trip execution | Yes, through B1b's published boundary, both providers, both pipelines. | Yes, the same. |
| Proof results | F 4 cases, H 2 cases, all pass. | F 4 cases, H 2 cases, check 1 case, all pass. |
| Trusted assumptions | B1b's, plus: packets are pure words, so identity/no-op hooks are exact. | B1b's; normal-path ownership only (a trap abandons); `release` only ends the owner statically: the definer must implement any disposal or transfer its bits need (none, for these packets). |
| IR limits found | Uncounted copy is refused, so a hook pair must exist even when it does nothing. | Without the rule, a defining module could not end an owned linear value of its own type. |

**WASM sizes** (bytes, plain / inlined), against V3's 108 / 108 / 280 /
240: O1 PacketA 156 / 156, PacketB 156 / 156, Wire 329 / 288, client
345 / 345. O2 PacketA 108 / 108, PacketB 108 / 108, Wire 319 / 278,
client 282 / 282. O1's growth is the two exported hooks per module; O2's
providers are V3's size, and its Wire carries `take` beside V3's `read`.
No timing was measured.

## Decisions for Sasha

1. **Packet semantics.** Both now execute through B1b. O1 makes packets
   values (copyable, counted, no-op hooks) with no IR change. O2 keeps
   them linear, single use enforced, with the `release` rule. Which
   semantics should packets that ordinary clients use have?
2. **The rule.** Merge the `release` rule into the IR (it widens what
   the checker accepts for linear types only), or keep O2 experimental.
   ChatGPT is asked to review it.
