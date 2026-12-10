## Separate abstract value construction from runtime encodings

**Priority:** P3
**Status:** open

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
      and a narrowly scoped trusted implementation boundary. State what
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

### Related

- [Closed named](./closed-named.md): general provenance introduction.
- [Addressless pack edges](./addressless-pack-edges.md): concrete fixes
  independent of this investigation.
- [Modular runtime](../../../doc/sasha-gil/wasm/modular-runtime.md):
  representation choices should be replaceable where contracts permit.
