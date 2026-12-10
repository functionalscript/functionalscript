## Exercise Code IR without the FJS runtime

**Priority:** P3
**Status:** open

### Problem

The IR has a language-independent data form and checker, but much of
its integration work is driven by FAST and the FJS runtime. Small
independent examples can distinguish genuine restrictions from
implementation choices before investing in another frontend or target.

### Tasks

- [ ] Inventory existing hand-written IR proofs and reuse their
      harnesses and examples where they already demonstrate independence.
- [ ] Exercise a scalar or algebraic computation and an imperative
      loop over integer memory, without Any, String or NaNVM services.
      Document the target services actually required.
- [ ] Exercise a custom sealed representation and a non-heap resource
      with explicit ownership contracts. Include accepted and refused
      cases; use a sum containing a resource to investigate composition.
- [ ] Exercise composition of independent modules, including
      initialization and ownership hooks where applicable.
- [ ] Check plain and owned stages, emitted structure and execution
      where supported. Record actual declared imports separately from
      observed calls. Record unsupported cases as findings rather
      than silently adding capabilities or weakening checks.
- [ ] Feed concrete findings into the related issues; keep useful
      examples as proofs or guide examples, not a second runtime.

### Related

- [Abstract value construction](./abstract-value-construction.md).
- [Resource contracts](./resource-contracts.md).
- [Composition boundaries](./composition-boundaries.md).
- [No Rust](./no-rust.md): a separate FJS integration milestone;
  these examples do not replace its exit criteria.
