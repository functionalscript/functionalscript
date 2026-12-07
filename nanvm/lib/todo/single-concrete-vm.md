## Use one concrete NaNVM

**Priority:** P3
**Status:** wip

### Problem

The production runtime previously wrapped its values in `Any<A>`. Its single
backend supplied associated types, function construction and literal loaders.
Generated modules depended on a backend alias in the enclosing Rust module.
The replacement uses concrete Rust types in the runtime and generated code.
[VM values](../src/vm/) · [Storage](../src/vm/storage/) ·
[Rust module printer](../../../fjs/compiler/rust/) · [serializer](../../../fjs/rust/serializer/)

### Proposal

Expose concrete Rust values under `nanvm_lib::vm`. A compiled module should
return `Result<Any, Any>`, and a caller should be able to construct an array
or call a closure without importing a backend. Start with the existing storage
and function implementations. Keep their representation private enough that
content addressing can evolve inside the same VM. Adopting content identity
is a later semantic step: two fresh closures can currently compare unequal
even when they share code and captures. The migration must preserve that case.
[Execution models](../../../fjs/edag/execution-models.md)

Use generated programs with independently checked expectations as the
behavioral baseline. The operator corpus already exercises EDAG cases on
JavaScript and NaNVM. The low-level IR also has seeded programs whose emitted
WASM is checked against JavaScript. Those checks exercise different paths:
the Rust printer calls the concrete value API, while the WASM path crosses
L0. The concrete Rust layout can evolve behind that ABI.
[Operator corpus](../../../fjs/nanvm/README.md) · [IR comparison](../../../fjs/ir/from_fast/random/README.md)

### Tasks

- [x] **Pin behavior at the public entry points.** The generated operator
  corpus, module fixtures and L0 proofs exercise the runtime. Inspection
  tests count transient clones and owned unpacking on production values.
  [Inspection tests](../src/vm/any/inspection_test.rs)
- [x] **Remove VM selection from the Rust module generator.** Fixtures and
  the corpus use ordinary Rust module declarations.
- [x] **Use concrete values in the harness runner.** The runner takes a
  `Module` and an `Action` and reports thrown values as `Any`.
  [Value type](../src/vm/any/mod.rs) · [Harness runner](../../harness/src/lib.rs)
- [x] **Expose the production value types and literal descriptors.** Callers
  can name the types directly in signatures and statics.
- [x] **Specialize typed L0.** Builders, calls and the ABI adapter use the
  concrete values. The IR host proofs exercise ownership, throws and traps.
  [L0 interface](./l0-interface.md)
- [x] **Specialize the remaining value API.** `Any` wraps `Unpacked`. Arrays,
  objects, strings and bigints use concrete storage. `Function` supplies
  the constructors and accessors for closures, frames and recursive groups.
- [x] **Switch code generation and its consumers together.** The compiler,
  EDAG printer and serializer emit concrete Rust. The tests, demos, harness,
  effects host and self-hosted compiler consume the same API.
- [x] **Retire backend selection.** The VM traits and fallback literal
  loaders are gone. Identity and container operations shared by real callers
  retain their own traits.
- [ ] **Align the architecture notes as each step lands.** Update the VM
  and Naive READMEs and the plans that reserve storage or reclamation work
  for a second VM. Keep the resource limitations and their tests explicit.
  [Deep value drop](./deep-value-drop.md) · [String slices](./string-slices.md) ·
  [Per-VM corpus tests](../../../fjs/nanvm/todo/should-panic-per-vm.md)

A narrow public trait is still an option when a named algorithm needs to run
on more than one value implementation. Generic conformance tests are a
low-priority follow-up if another consumer appears. The migration is complete
when production and generated Rust use the concrete API and the existing
language and ABI checks pass.
