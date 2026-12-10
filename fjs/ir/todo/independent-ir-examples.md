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

### I2–I4: standalone execution (in progress)

Start with the existing scalar and memory witnesses. Use the existing
check/emit/write path and instantiate the emitted bytes directly with
an empty import object for the scalar case and only the declared memory
for the memory case. Assert WebAssembly.Module.imports and representative
results. Reuse the existing fixtures; do not add a general loader or
duplicate the twin harness. Keep indirect calls as a separate slice if
they require table setup. Then move to resource contracts and composition.

This inventory is based on reading source and expected WAT, not on a
new proof run. No execution or import-section result is claimed here.

### Investigation plan (owner constraint: no core changes)

Only add or adapt proofs, test fixtures and documentation. Do not change
the checker, IR types, lifetime, emitter, linker or runtime to make an
example pass. A refusal or unsupported composition is a finding, not
permission to weaken a contract. Keep the no-Rust roadmap independent.

#### I2–I4: finish the existing execution slice

- Review the direct instantiation proofs in PR #4452 against the current
  compiler APIs, WAT expectations and fixture signatures. Run required
  type checking and scoped tests before marking these tasks complete.
- Check scalar imports are empty, memory imports contain only memory,
  indirect calls use an internal table, and T.cell/C.cell imports are
  empty. Check representative results and retain existing twin proofs.
- Add a bounded integer-memory loop if the existing fixtures do not
  combine integer control flow and memory. Use initialized memory, zero
  and nonzero iteration counts, and assert final bytes and result.
- Distinguish independence of emitted code from dependencies of the
  compiler or test process. C.cell's no-op hooks do not establish
  resource accounting.

#### I5: observable non-heap resource

- Start from Lin.res in lifetime/proof.f.js. Use a minimal test-only
  interface with a distinct ABI, one sealed variant, an i64 carrier,
  open returning an owner, peek borrowing it, and close consuming it.
  Omit Any, L0, literals, constants and unrelated members initially.
- Use a host-side set of live opaque token IDs, a monotonic ID source
  and an event log. Reject unknown or closed tokens, duplicate closes
  and invalid borrows. This is a simulated external capability, not
  a heap allocator or a claim about OS resource safety.
- Positive cases: acquire/borrow twice/close; transfer through a local
  function; mutually exclusive branches each consuming the owner;
  bounded loop with acquisition and release per iteration. Assert
  returned values, ordered events and an empty live set after normal
  completion. Test zero and multiple iterations.
- Negative cases: implicit copy of a linear value, abandoned owner,
  use after transfer, and inconsistent ownership at a join. Record
  which stage refuses each and why; do not execute rejected modules.
- Try a sum with an empty alternative and a resource-bearing alternative.
  Check construction, matching, transfer and consumption, then an
  abandoned resource-bearing alternative. If the present type or
  lifetime rules refuse the design, record the smallest reproducer.
- Separately investigate an explicit failure after acquisition and
  nested calls. Record the surviving host tokens and the existing
  failure contract; do not assume automatic unwinding or introduce
  recovery hooks. Reset the test host between cases.
- For accepted cases check plain IR, lifetime output, owned checking,
  emitted imports and execution. Assert exact declared import names
  and separately log observed calls. Unused declared members need not
  be pruned for this experiment.

#### I6: independent composition

- Inspect existing link proofs and identify the supported interface
  binding entry point; do not expose private linker helpers just for
  this experiment.
- Construct a provider defining a custom sealed type and its operations,
  and a consumer importing its interface. Test a scalar operation first,
  then a value crossing the boundary with ownership hooks.
- Compare standalone interface binding with linked execution where the
  existing API permits it. Check name collisions, signature mismatch,
  missing definitions, hook reachability and initialization order using
  the existing contracts. Add negative witnesses only where supported.
- Record whether the current public linking path requires FJS-specific
  interfaces. If it does, keep the independent interface proof and
  report the limitation instead of generalizing the linker now.

#### I7: conclusions and exit

- Maintain a matrix of witness, plain/owned acceptance, structural
  evidence, actual imports, observed calls, result and limitation.
  Distinguish source inspection, unrun proofs, passed proofs and refusals.
- Feed minimal reproducible findings into resource-contracts,
  abstract-value-construction, closed-named or composition-boundaries
  as appropriate. Do not duplicate existing issues or promise a design.
- Keep useful proofs in the existing suites; add a short guide example
  only after validation. No second runtime, frontend or target.
- Split the work into the current I2–I4 PR, an I5 proof slice, and an
  I6 composition slice if needed. Fold small documentation updates
  into the relevant open PR. I7 closes this TODO only after the evidence
  and remaining limitations are recorded. No merge without owner approval.

### Codex handoff (PR #4452)

Branch: chatgpt/ir-standalone-proofs, stacked on #4450. The existing
host proof file contains I2–I4 plus initial I5 and I6 witnesses.
None of the new proofs has been executed in this session.

- I5: standaloneResource isolates a linear Token interface, observes
  acquire/borrow/transfer/close, and asks lifetime to refuse abandonment
  and double consumption. Verify actual import descriptors (including
  whether unused kind is emitted), type checking and event order.
  Remaining: branch/loop, sum, failure and nested-call cases above.
- I6: standaloneComposition binds a scalar provider's WASM exports to
  a consumer's declared interface. This is target ABI composition,
  not IR linking. Existing link is L1-specific (l1.* self names and
  import-name compatibility); merged is private and specialized
  wrappers redirect particular FJS interfaces. Do not expose or
  generalize it. Remaining: sealed provider/consumer, hooks, init,
  negative cases and precise limitations.
- Review all new code, especially fixture signatures, Interface shape,
  plain/owned checks and import assertions. Run ./dev.sh tsc and scoped
  wasm tests in the repository environment. For new authored .f.js
  fixtures also run compile and required coverage. Fix proofs only;
  report any core limitation with a reproducer.
- Do not merge or alter core/runtime. Coordinate one executor per
  branch; update the PR and TODO with actual results before I7.

### Related

- [Abstract value construction](./abstract-value-construction.md).
- [Resource contracts](./resource-contracts.md).
- [Composition boundaries](./composition-boundaries.md).
- [No Rust](./no-rust.md): a separate FJS integration milestone;
  these examples do not replace its exit criteria.
