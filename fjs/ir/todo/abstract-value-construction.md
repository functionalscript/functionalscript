## Separate abstract value construction from runtime encodings

**Priority:** P3
**Status:** wip

### Problem

The [checker](../check/module.f.js) imports String pack patterns and
BigInt box constants to decide which bit expressions may seal a counted
value without acquiring an owner. Changing those representations can
therefore require changing the checker. The existing
[closed named](./closed-named.md) task addresses provenance of leaves,
but does not by itself establish the validity of a whole representation
or its ownership.

### Tasks

- [ ] Compare checked constructors, declarative representation rules,
      a narrowly scoped trusted implementation boundary, and typed physical
      representations. State what
      each proves and what remains trusted; do not accept arbitrary
      predicates as proof of ownership.
- [ ] Use existing String and short-BigInt packs as motivating cases.
      Preserve provenance, normalized signs, stable evaluation and
      ownership across seal, unseal, release and inlining.
- [ ] Test an unrelated sealed type with its own representation. Its
      rules must not depend on a FunctionalScript variant name.
- [ ] Propose the smallest common mechanism that removes the need for
      runtime encoding knowledge in the checker, or record why a
      specialization should remain. Obtain a design decision before
      implementing a new contract.

### Declared-shapes step 3 (2026-12-28)

The owner-approved [declared shapes](../../../doc/sasha-gil/ir/declared-shapes.md)
plan now supplies the direction. Its [evidence checkpoint](../../../doc/sasha-gil/ir/declared-shapes-gates.md)
keeps the old pack rule and the brands in place until the gates pass.

- [x] Add raw-word witnesses for canonical short BigInt result words and
      admission, including JS, native C, long-to-short finish and the
      signed-zero cases; execute the zero-sign and packing-shift
      mutants. See the [witness slice](../../../doc/sasha-gil/ir/declared-shapes-gates.md#executable-witness-slice-2026-12-28).
      The old checker and production implementation are unchanged.
- [ ] Complete the production/host route inventory (including initialized
      constants and callback/effect admission) and repeat the evidence
      against the actual checker-switch base.
- [ ] Re-run the differential pack audit before the checker switch;
      classify the relaxations and keep the provider proof separate from
      the no-owner proof. Step 4 remains gated.

### Design checkpoints

See [representation algebra](../../../doc/sasha-gil/ir/representation-algebra.md).
These steps record proposals, not approved implementation contracts.

- [x] F1–F2: finite fields and packed product design, including independent witness.
- [x] F3–F4: encoded unions, disjointness and zero-cost conditional narrowing
      (both branches, nested subsets, unchanged owner or borrow, inlining).
- [x] F5: abstraction, layout identity and composition visibility.
- [x] F6–F7: resource provenance and ownership in products and unions.
- [x] F8: typed storage, partial initialization and traversal.
- [ ] Validate against existing IR and lowering; obtain owner design decision.

### Related

- [Closed named](./closed-named.md): general provenance introduction.
- [Addressless pack edges](./addressless-pack-edges.md): concrete fixes
  independent of this investigation.
- [Modular runtime](../../../doc/sasha-gil/wasm/modular-runtime.md):
  representation choices should be replaceable where contracts permit.
- [Architecture direction](../../../doc/sasha-gil/ir/direction.md):
  static composition descriptors; defer first-class packed types; keep
  this checker's String and BigInt rules until a separate decision.
- [V3 composition obligations](../../../doc/sasha-gil/ir/representation-v3-decision.md):
  checked facts and the trusted provider contract for the next bridge.
- [Composition-private bridge](./composition-private-bridge.md): next
  experiment after V3; ordinary clients do not import `bits`.

V1 is in progress. Compare pure packed construction and projection on the protocol word and s2x16 witnesses.
