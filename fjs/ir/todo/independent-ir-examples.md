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
- [x] Exercise a scalar or algebraic computation and an imperative
      loop over integer memory, without Any, String or NaNVM services.
      Document the target services actually required.
- [x] Exercise a custom sealed representation and a non-heap resource
      with explicit ownership contracts. Include accepted and refused
      cases; use a sum containing a resource to investigate composition.
- [x] Exercise composition of independent modules, including
      initialization and ownership hooks where applicable.
- [x] Check plain and owned stages, emitted structure and execution
      where supported. Record actual declared imports separately from
      observed calls. Record unsupported cases as findings rather
      than silently adding capabilities or weakening checks.
- [ ] Feed concrete findings into the related issues; keep useful
      examples as proofs or guide examples, not a second runtime.
      Findings are linked from the related issues below; each proposed
      change needs its own owner-approved task.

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

### Results

Each row is a passing proof. Host proofs are in
[wasm/proof.mjs](../wasm/proof.mjs) (`standalone*` and `code`), pure ones
in [lifetime/proof.f.js](../lifetime/proof.f.js) (`independent`) and
[link/proof.f.js](../from_fast/link/proof.f.js) (`linkIndependent`). The
fixtures `ledger`, `token`, `holding`, `counter`, `shared` and `sharing`
are in [testlib](../testlib.f.js). Every module is instantiated with
`WebAssembly.Instance` and the imports listed, without the counting host.

| Witness | Imports asserted | What runs | What it shows |
| --- | --- | --- | --- |
| `samples` (`standaloneScalar`) | none | `max`, `sum`, `sign` | Scalar IR needs no host service. |
| `addressing` (`standaloneMemory`) | `fjs:l0.memory` only | stores, loads, copy | Memory is the only service; the host makes it. |
| `code` | none | direct and `call_ref` calls | The emitter owns its table and element segment when no interface is hosted. |
| `tagging` (`standaloneSealed`) | none | `match` on `T.cell` | A custom sealed representation, with no hooks. |
| `counting` (`standaloneCounted`) | none | lifetime's `dup`/`drop` calls | Hooks are called; they are identity and no-op, so this is no accounting. |
| `ledger` + `holding` (`standaloneResource`) | ledger: memory only; consumer: `test:token` `open`, `peek`, `close` | borrow twice, move through one and two own parameters, either arm consuming, a loop of 0 and 3 turns, a trap after open | Linear resource with ordered events; the live table is empty after each normal exit, and the ledger's own loop over its memory counts it. |
| `counter` + `sharing` (`standaloneAccounting`) | consumer: `test:cnt` `make`, `dup`, `drop`, `read` | lifetime copies for an own parameter and drops at the end | Real accounting through hooks of another module: count back to 0, events `make dup drop read drop`. |
| `samples` + `arithmetic` (`standaloneComposition`) | `test:arithmetic` | bound `max`; missing module, missing function, `sum` of other WASM types | ABI binding of separately emitted modules; the engine refuses only missing names and WASM type mismatches. |
| `holding` (`lifetime` `independent`) | — | golden owned stage; refusals of abandon, double close, use after close, a one-arm close, a field read | The pass's rules for `Lin` hold for an interface that imports nothing of L0, with their exact messages. |

### Findings

Each is a minimal reproducer in the proofs above, and the stage that
answers it. None is fixed here.

1. **A module cannot implement a linear type it defines.** `release`
   is written only by the lifetime pass, in a drop hook or a slot store,
   so a `close(own r: res)` in the defining module is refused by the
   checker: `release: only the lifetime pass releases a value, as the
   argument of its type's drop`. The ledger therefore takes `u(64)`, and
   the sealed type and its ownership live only in the consumer's
   interface. See [resource contracts](./resource-contracts.md).
2. **No resource in a sum or a product.** The checker refuses
   `sum({ none: unit, some: res })` (`the one sum of this slice is bool`)
   and a product parameter that holds a token (`{ x: res } is not in this
   slice`); lifetime refuses taking a token out of a product field
   (`a copy of field x is needed`). An optional handle is not expressible.
3. **A trap leaks an owned linear resource.** Lifetime refuses a throw
   while a linear value is owned (`refuse.throwing`), but accepts a
   `trap` or `misuse` there and closes nothing before it.
   `standaloneResource.trapped` leaves token 1 live in the ledger; no
   unwinding or recovery contract exists for non-heap resources. This is
   the same class as the host-held-roots defect of #4462, for resources
   that no recount can find.
4. **Ownership is not in the ABI.** Binding checks WASM types only: a
   `close` of type `(i64) -> ()` that closes nothing binds, and token 1
   stays live (`standaloneComposition.contract`). Linear, counted and
   borrowed parameters all lower to the carrier. See
   [composition boundaries](./composition-boundaries.md).
5. **Uninitialized constants are silent.** A module's constants are
   made by its exported `init`. Before `init`, `scale(1)` answers 1
   instead of 43: the constant reads as 0, not a refusal
   (`standaloneComposition.init`). The loader owns the order.
6. **Constants do not cross the ABI.** A module exports its functions
   and `init` but no constant, and an interface constant is a global
   import, so a consumer that reads `Based.base` cannot bind to the IR
   module that defines it (`LinkError`).
7. **`link` composes L1 only.** `link(ledger)(holding)` is refused,
   `L1 imports Memory, and the program Token`: imports must equal L1's
   and nothing redirects an interface call to the provider. `linkAny`,
   `linkString` and `linkHeap` redirect fixed FJS interfaces. Composition
   of independent IR modules before emission has no entry point today.
8. **Every declared function is imported, used or not.** A one-off
   run (not pinned by a proof) emitted an import for an interface
   function that no body calls, so a consumer's interface must name only
   what its provider exports. `token` therefore names no `kind`.

### Remaining

- Indirect calls (`call_ref`) that take a non-heap resource: existing
  `Lin` cases cover refusals only.
- Several defining interfaces in one program, and hook reachability and
  initialization order under a generic pre-emission link: blocked on
  finding 7, which needs an owner-approved design task first.
- A recovery policy for finding 3 belongs to
  [resource contracts](./resource-contracts.md) and
  [recover by exceptions](./recover-by-exceptions.md), not here.

### Related

- [Abstract value construction](./abstract-value-construction.md).
- [Resource contracts](./resource-contracts.md).
- [Composition boundaries](./composition-boundaries.md).
- [No Rust](./no-rust.md): a separate FJS integration milestone;
  these examples do not replace its exit criteria.
