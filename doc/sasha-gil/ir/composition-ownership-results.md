# Ownership across the B1 boundary: O1 and O2 results

Follow-up to the [B1 results](composition-private-bridge-results.md).
B1 answers who may compose the representations; this note answers how
values and owners cross the composition. Experimental code, no
production change, no IR checker, linker, emitter or runtime change.
V3's packet modules and their linear types are unchanged: O1 and O2 are
variants built next to them, not edits of them.

Code: [fjs/ir/ownership-b1](../../../fjs/ir/ownership-b1/module.f.js).
The B1 gate and loader ([fjs/ir/bridge-b1](../../../fjs/ir/bridge-b1/module.f.js))
are reused; the only change there is `interfaceOf`, which now shows a
counted type's hooks (below), and the export check, which counts a name
that is both public and bridge once.

## Running it

```
node --test --test-name-pattern=ownership-b1 fjs/emergent_testing/js-only.mjs
node fjs/fjs-preview.mjs t
```

The first runs the host proof (WebAssembly execution), the second the
FJS proofs, with 100% coverage of `module.f.js` in both folders.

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

The packets stay linear. The interfaces take an owner and give one:
the provider's bridge `bits(own v: Packet) -> u32`, Wire's
`injectA(own v: PacketA) -> Wire`, `injectB(own v: PacketB) -> Wire`,
and a terminal `take(own w: Wire) -> u16`.

- **Client contract: holds on the normal path** (F `consumingClient`).
  `take(injectA(make(x, y)))` passes both pipelines and imports `make`,
  `injectA`, `take`. Refused, with the owned stage's own reasons: use
  after a consuming injection, two consuming injections of one packet
  (`a copy of p is needed, and Packet is linear`), a live Wire owner
  left over (`nothing drops it`), a foreign packet (`Wire.injectA's v is
  Packet, not Packet`: PacketB's type where PacketA's is required), and
  a client converting a carrier, by `unseal` or `seal`.
- **Wire's injections: expressible** (F `consumingWire`). Each moves its
  owner into the provider's consuming `bits` and seals the answer. No
  dup or drop is written.
- **Trap semantics.** A trap abandons every owner, so a client that
  traps with a live Wire owner passes. Ownership is checked on the normal
  path only, as everywhere in the IR.
- **Not expressible: the bodies that end an owner.** The provider's
  `bits(own v)` and Wire's `take(own w)` are refused: `bits: v is left
  over, and Packet is linear: nothing drops it`, and the same for `take`
  (F `consumingBridge`, `consumingWire`). Both alternatives are refused
  too: `release(unseal(v))` (`only the lifetime pass releases a value`)
  and a type with a `drop` and no `dup` (`names a drop and no dup, and a
  counted type names both`).

**The missing rule.** A defining module has no way to end an owned
linear value of its own type. `unseal` lends and does not consume; only
the lifetime pass writes `release`, and only as the argument of a type's
`drop`; and a type either has both hooks or none. So the round trip
`make -> injectA -> take` type-checks for the client but cannot be
built, and O2 has no execution witness. The smallest rule that would
close it is a consuming unseal in the defining module: `unseal` of an
owned value of a linear type it defines, ending the owner and giving the
bits. That is a checker change, which this experiment does not make.

## O1 and O2 compared

| | O1 copyable packets | O2 consuming injection |
| --- | --- | --- |
| Value semantics | A packet is a value: copied freely, used any number of times (`twice`). | A packet is used once; each owner is consumed exactly once. |
| Ownership semantics | No owner: copy values are plain. Single use is not enforced. | Linear owners, moved through `own` parameters; single use is enforced on the normal path. |
| Provider interface | `make`, plus typed `dup`, `drop`; bridge `bits`, `dup`, `drop`; type counted, all variants copy. | `make`; bridge `bits(own v)`; type as V3, linear. |
| Bridge signature | V3's `bits(v)`, borrowed. | `bits(own v) -> u32`, consuming. |
| Lifetime operations | None written; hooks are never imported or called. | None written; would need a consuming unseal that does not exist. |
| WASM imports and exports | Wire imports `PacketA.bits`, `PacketB.bits`; client imports `make` ×2, `injectA`, `injectB`, `read`. Providers and Wire also export `dup`, `drop`. | Client imports `make`, `injectA`, `take`; Wire's injections import `bits`. |
| Round-trip execution | Yes, through B1b's published boundary, both providers, both pipelines. | No: provider `bits` and Wire `take` are refused. |
| Proof results | F 4 cases, H 2 cases, all pass. | F 3 cases, all pass (they assert the refusals). |
| Trusted assumptions | B1b's, plus: packets are pure words, so identity/no-op hooks are exact. | B1b's; normal-path ownership only (a trap abandons). |
| IR limits found | Uncounted copy is refused, so a hook pair must exist even when it does nothing. | A defining module cannot end an owned linear value of its own type. |

**WASM sizes** (bytes, plain / inlined), against V3's 108 / 108 / 280 /
240: O1 PacketA 156 / 156, PacketB 156 / 156, Wire 329 / 288, client
345 / 345; O2's Wire with the injections only, 194 / 194. O1's growth is
the two exported hooks per module. No timing was measured.

## Decisions for Sasha

1. **Packet semantics.** O1 makes packets values (copyable, counted,
   no-op hooks) and works today with no IR change. O2 keeps packets
   linear and needs one checker rule. Which semantics should V3 packets
   have, if ordinary clients are to round-trip?
2. **If O2:** a consuming unseal in the defining module is the smallest
   rule found. It is a checker change, so it needs its own decision and
   its own PR; it is not made here.
3. **If O1:** whether V3's providers should adopt counted copy types, or
   whether O1 stays an experiment next to them.
