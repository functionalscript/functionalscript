# V3 · Independent packet providers

**Architecture approval recorded on #4608.** The owner's approval of
recommendation B and a composition-private bridge is in
[direction.md](https://github.com/functionalscript/functionalscript/blob/677a51666d2d85930d1186df2953e07338b9bf01/doc/sasha-gil/ir/direction.md)
at `677a51666d2d85930d1186df2953e07338b9bf01`. The `direction.md` on
this isolated tree does not carry that approval paragraph. This note
remains the experiment report:
sealed IR for the value operations, a small static contract at
composition when more than one provider can be selected, and no new
type former for this example. The experiment exposed `bits` on the
provider ABI. The approved direction keeps the word opaque to ordinary
clients of that ABI, so the next bridge is private to composition.
Today's import interface does not enforce that. The checked
obligations, trusted provider contract, and experiment limits are in
[representation-v3-decision.md](./representation-v3-decision.md).
ChatGPT owns the bridge design.

## Integrated source

Started with main `e109a5658f2ba6b0fa324bab22afd9379e7e3623`.
The merge point before integration repair and V3 code is
`1843b4e4b445fbed4ed808c9d9250466fbe5b91f`. All heads below were open.
Only #4603 stacked on another listed PR. Its history includes #4589.

| PR | Integrated head | Role |
| --- | --- | --- |
| #4488 | dc966af444892bc050b9a0fa9c30dfbccfbdfaab | V1 packed products |
| #4494 | 1bec4bea76e75403ed21acaf0a8ee40285d68a19 | String equivalence |
| #4506 | 24c43065936d0e4bd7340ad224cad9dfb70fb460 | N2/N3 |
| #4583 | e2325c2df06d8d6e4ff0931dec4e71cb98f80ae9 | V2 layout and disjointness helper used directly |
| #4589 | bbcdd2c9673ff8e3be377cb0b143d57d49fac3a2 | Host name claim |
| #4603 | 9fcffe3ffe7b20db138c52e576cd07674025d1d8 | JS host implementation |
| #4604 | 32537645e10ecd933762787fb5d1eef732f1027e | Compiler probe |

Git merged cleanly. The compiler probe still imported the old counting
host removed by #4603. The integration-only edit uses jsHost at the
renamed path. The identity control returned 42 through fjs:host. The
historical fjs:l0 import evidence in #4604 belongs to its original SHA.

## What crosses the boundary

[PacketA](../../../fjs/ir/providers-v3/a.f.js) and
[PacketB](../../../fjs/ir/providers-v3/b.f.js) instantiate a common
[endpoint recipe](../../../fjs/ir/providers-v3/endpoint.f.js). Each
defines its own Packet, constructor and bits function. Neither imports
the other or Wire. The recipes specialize to i32. A has prefix 0xa
and unsigned fields of 12 and 16 bits. B has prefix 0xb and fields of
20 and 8 bits. Range-checked inputs cannot write the prefix. The two
high nibbles thus conservatively cover all constructor results.

[Wire](../../../fjs/ir/providers-v3/module.f.js) statically selects those
definitions and imports their nominal interfaces. Its own Packet has two
variants. The V2 check requires well-formed equal-width layouts with a
conflicting bit fixed by both masks. One such bit suffices. No conflict
means refusal even if some unstated semantic invariant excludes overlap.
Exact tuple comparison then pins each name, variant and field split.
This is a closed selection of known implementations. Metadata does not
authenticate code. The endpoint recipe alone is no validation boundary.

Wire cannot directly unseal either input. The provider's bits function
unseals its own packet. Wire seals that same i32 into its own subset.
The kind test is total on the admitted union only. A non-A word is
treated as B, so it cannot serve as a raw word validator. The first
match binder carries A and the default binder the complement B.
The inliner checks the input and renames binders. The lifetime pass
and owned check run again on the resulting IR. All values are uncounted.
No fact about an owner, borrow, address or release follows from this test.

## Enforcement ledger

See the [executable proofs](../../../fjs/ir/providers-v3/proof.f.js).

| Witness | Enforcer and outcome |
| --- | --- |
| Overlap including a shorter prefix, identical envelopes, 32 versus 64 bits | V2 disjointness helper refuses. IR alone has no envelope declaration. |
| Same name and new disjoint prefix, forged name, duplicate provider name, oversized prefix | Static helper refuses through exact selection or prefix fit. |
| Same physical definition under two module names | IR refuses returning PacketB.Packet as PacketA.Packet even with the same variant and carrier. |
| Correctly shaped raw 0xa1234567 passed to injectA | IR refuses the integer in place of the nominal argument. A WASM caller sees only i32. |
| Outside client or PacketB seals PacketA | Both IR checks diagnose defining-module authority. |
| Unrefined projection, also under a Boolean kind equality | IR rejects both calls. The typed match branches pass, including after inline. |
| A seals a B word, or Wire claims B for an A word | Both pass IR checking. Truth of a provider's seal, kind and bridge remains trusted. |

The proof of nominal separation uses a second imported interface with
the same type definition. It is independent of the disjointness test.
The provider name is a lookup key. The selected module graph, the ABI
binding to its implementation and legitimate calls at the external WASM
boundary are trusted. A matching tag cannot confer provenance. A client
can inspect exposed bits and a malicious provider can lie. An opaque
production version would need restricted bridge access and checked
generation or verification of the bodies behind the declared contract.

## Emission

Run `.\dev.ps1 node doc/sasha-gil/ir/representation-v3.mjs` from root.
The [harness](./representation-v3.mjs) emits three separate modules
and binds the two selected WASM instances to Wire. Static IR composition
here means choosing definitions, validating layouts and generating the
consumer before emission. It does not merge three Defines into one.
The specialized [linker](../../../fjs/ir/from_fast/link/module.f.js)
has runtime-specific merging and rooting. A single module with multiple
private defining authorities would require additional linking rules.

| Binary | Bytes | Observed instructions |
| --- | ---: | --- |
| Each provider | 108 | No imports. bits is local.get. |
| Wire | 280 | Each injection does local.get then calls its provider's bits. read calls kind and one projection. |
| Wire after inline | 240 | Both bridge calls remain. read calls kind once, compares to zero, branches and masks with 65535 or 255. |

The only imports are PacketA.bits and PacketB.bits. No memory, allocation,
representation conversion or validation call appears. The dispatch test
remains. No second test implements narrowing. Both versions passed zero,
interior and maximal inputs per provider, including signed JS i32 returns
compared as unsigned words. The calls across modules preclude a claim
of zero instruction overhead. No timing comparison was attempted.

## Alternatives and runtime implications

* **A · Existing IR.** As in [V1](./representation-v1.md), write checked
  constructors and scalar operations. [V2](./representation-v2.md)
  widens one provider's subset directly. Independent types instead need
  an authorized bridge. A works with a fixed audited pairing, at the cost
  of checking layout agreement and classifier truth by hand.
* **B · Static contracts.** Retain A's IR. At selection, bind a nominal
  key to an authoritative provider, carrier, conservative mask/value
  cubes and permitted introduction and projection operations. Verify
  field domains, disjointness and the exact required dependencies.
  Generate the bridge and classifier from that same selection or check
  them against it. V3 implements only the closed two-prefix case. A
  restricted linker bridge would avoid public bits and require preserving
  its authority through linking and inlining. More descriptors alone
  cannot prove arbitrary implementation code.
* **C · First-class packed and encoded types.** None of these cases
  requires C. It would put physical contracts into signatures and require
  new equality, refinement, lifetime, inlining and emission rules. It
  would still need trustworthy introduction and effect contracts.

For Any, use [box](../../../fjs/ir/runtime/box/module.f.js) and the
selected runtime modules as today's encoding authorities. The following
is a proposed split, beyond this experiment.

| Provider | Construction and projection | Additional obligations |
| --- | --- | --- |
| Number | Any.from_f64 canonicalizes NaN before sealing bits. The narrowed numeric path projects to f64. | Copy. Cover finite numbers, infinities, signed zeros and canonical NaN against reserved words. A prefix pair alone is insufficient. |
| String | Bind the literal maker, short layouts and branded code units to the selected String. Project length and UTF-16 units through that provider. | Distinguish short, static and heap forms even where observations agree. Static backing and live heap storage have different lifetimes. |
| BigInt | Bind short magnitude chunks and the sign normalized at zero to one constructor. Project through the selected BigInt implementation. | A long value needs the correct heap object, limb invariants and release policy. |

The [checker](../../../fjs/ir/check/module.f.js) recognizes specific
short String packs and normalized BigInt signs on address-free counted
seals. Moving those tables out would require checked introduction recipes
with branded inputs, dependent sign conditions and evidence that these
forms carry no address. A descriptor claiming copyability cannot replace
that evidence. Keep the specialized checks until equivalent negative
proofs exist. The [lifetime pass](../../../fjs/ir/lifetime/module.f.js)
still needs explicit copy subsets and dup/drop contracts. Any dispatches
reference operations to the selected Heap or host function hooks.
Preserve recovery and root obligations separately from classification.
Plain kind assumes admitted values. Checked host references and debug
Heap.type_of require the corresponding host and Heap contracts. Neither
classifier agreement nor a bit mask proves liveness. See [N2](./nanbox-formal.md)
and [N3](./nanbox-classifier.md) for the partition work.

The architecture approval is the #4608 `direction.md` note cited
above. Experiment obligations are in
[representation-v3-decision.md](./representation-v3-decision.md).
No production checker, ownership, runtime or language change is
proposed for merge here.

## Validation

Windows x64, Node 26.15.0 via mise. The tested code is
`57f1f3e1ef35ae441f502e3fdaade96a04b2a00e`. Its parent
`4348d0bf031412a7dd5ef6e07d5b3b3084472a28` contains the integration
repair. The following runs exited 0.

| Directory | Command | Observed summary |
| --- | --- | --- |
| Root | `.\dev.ps1 tsc --diagnostics --pretty false` | 2,328 files |
| Root | `.\dev.ps1 npm start compile` | 1,430 checked |
| fjs/ir | `..\..\dev.ps1 npm start test` | 680 passed, 0 failed |
| fjs/ir/providers-v3 | `..\..\..\dev.ps1 npm start test` | 3 passed, 0 failed |
| Same | `..\..\..\dev.ps1 npm start compile` | 5 checked |
| Same | `..\..\..\dev.ps1 npm start cov node` | 1 passed, 0 failed, 0 cached |
| Root | `.\dev.ps1 node doc/sasha-gil/ir/representation-v3.mjs` | 6 cases before and after inline |
| doc/sasha-gil/ir | `..\..\..\dev.ps1 npm start test` | 0 discovered, direct harness above supplies execution evidence |

No cross-platform CI result, production Any execution through V3,
general-purpose linker verification or resource-provider test is claimed.
