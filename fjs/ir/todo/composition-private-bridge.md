## Keep the V3 word bridge private to composition

**Priority:** P3
**Status:** wip

### Problem

The [V3 experiment](../../../doc/sasha-gil/ir/representation-v3.md)
composes two independently sealed packet providers with existing sealed
types, `match`, and lifetime checks. Wire imports each provider's `bits`
function, so an ordinary client of the provider ABI can observe the
physical word. Today's import interface does not keep that bridge
private to composition. A public word export is also easy to misuse as
an unchecked cast from an integer to a nominal packet.

Sasha's [decision](../../../doc/sasha-gil/ir/representation-v3-decision.md)
pursues recommendation B with a composition-private bridge. The ordinary
IR client interface has no public `bits`. The bridge is not a universal
unchecked cast. Privacy, validity, construction authority, and ownership
stay separate. Production `Any`, the generic checker, and the existing
String and BigInt checks stay unchanged until a separate decision.

### Proposal

Keep sealed IR for the value operations. At composition, bind each
selected provider to a minimal representation and authority descriptor
and generate or admit a bridge that only that composition may use.
Ordinary clients keep the typed provider interface.

The decision record names the checked obligations (carrier, identity,
disjointness, authorized conversion) and the trusted
provider-implementation contract. This task tests the privacy and
conversion constraints. It does not migrate production encodings.

### Tasks

- [ ] Record the privacy mechanism and show that an ordinary client,
      a second provider, and a WASM `i32` caller cannot import or call
      the private bridge.
- [ ] Keep each conversion authorized for one selected provider.
      Refuse a word, or a foreign packet, used as another provider's
      nominal type.
- [ ] Preserve the refusal through inlining and the existing lifetime
      and owned checks. A kind test still confers no ownership fact.
- [ ] Restate, with proofs, what remains trusted: provider bodies,
      module-graph binding, ABI calls, and classifier truth on admitted
      values.
- [ ] Leave production `Any`, the generic checker, and String and
      BigInt checks unchanged. Stop for a separate owner decision
      before any of those move.

### Related

- [V3 decision](../../../doc/sasha-gil/ir/representation-v3-decision.md):
  checked-versus-trusted split and bridge constraints.
- [V3 experiment](../../../doc/sasha-gil/ir/representation-v3.md):
  independent providers and the current public `bits` imports.
- [Abstract value construction](./abstract-value-construction.md):
  later work on checker encodings; not this experiment.
- [Composition boundaries](./composition-boundaries.md): generic linking
  stays a separate question.
- [#4607](https://github.com/functionalscript/functionalscript/pull/4607):
  V3 experiment this decision follows.
