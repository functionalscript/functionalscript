## Exercise Code IR without the FJS runtime

**Priority:** P3
**Status:** wip

### Problem

The IR has a language-independent data form and checker, but much of
its integration work is driven by FAST and the FJS runtime. Small
independent examples can distinguish genuine restrictions from
implementation choices before investing in another frontend or target.

### Investigation boundary

This task permits proofs, fixtures and documentation only. Do not change
core types, checker, lifetime, emitter, linker or runtime to make an
example pass. Record a minimal reproducer and the stage that refuses it.
Any later implementation belongs to a separate, owner-approved task.

### Tasks

- [x] Inventory existing hand-written IR proofs and reuse their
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

### Inventory (source inspection, 2026-12-09)

Reuse the existing witnesses rather than building a parallel test suite.

| Witness | Existing evidence | Remaining question |
| --- | --- | --- |
| `samples`, `corners`, `bits`, `narrowing` in [testlib](../testlib.f.js) | Empty IR imports; structural and engine proofs in [wasm](../wasm/proof.f.js) and [host proofs](../wasm/proof.mjs) | Instantiate with an empty import object and assert the actual import section. |
| `addressing` | Memory-only IR interface; WAT expects only `fjs:l0.memory`; engine tests load/store/copy/grow | Instantiate with only a WASM memory; add a bounded integer-memory loop if existing cases do not cover it. |
| `code` in [WASM host proofs](../wasm/proof.mjs) | Direct and indirect calls in a module with empty IR imports | Inspect actual imports and supply only required target resources. |
| `tagging`, `counting` in testlib | Custom T.cell and C.cell, no IR imports; WAT checks tag dispatch and lifetime-generated hooks | Execute independently; identity/no-op hooks are not evidence of real resource accounting. |
| `Lin.res` in [lifetime proofs](../lifetime/proof.f.js) | Linear open/peek/close interface, accepted transfers and refused copies/drops | Existing fixture also imports L0. Isolate a non-heap witness and observe actual resource use; investigate a sum containing it. |
| `link` in [linker proofs](../from_fast/link/proof.f.js) | Artificial modules with empty imports, transitive inclusion and renaming | Independent defining interfaces, hook reachability and initialization contracts remain to investigate. |

The existing [engine harness](../wasm/testlib.mjs) constructs an L0 host
even for scalar-only modules. Its execution tests are valuable, but do
not by themselves establish that instantiation works with no runtime
host. Conversely, the presence of the host in the harness does not
prove that emitted code depends on it.

### Next slice (standalone scalar and memory proof in progress)

Start with the existing scalar and memory witnesses. Use the existing
check/emit/write path and instantiate the emitted bytes directly with
an empty import object for the scalar case and only the declared memory
for the memory case. Assert WebAssembly.Module.imports and representative
results. Reuse the existing fixtures; do not add a general loader or
duplicate the twin harness. Keep indirect calls as a separate slice if
they require table setup. Then move to resource contracts and composition.

This inventory is based on reading source and expected WAT, not on a
new proof run. No execution or import-section result is claimed here.

### Related

- [Abstract value construction](./abstract-value-construction.md).
- [Resource contracts](./resource-contracts.md).
- [Composition boundaries](./composition-boundaries.md).
- [No Rust](./no-rust.md): a separate FJS integration milestone;
  these examples do not replace its exit criteria.
