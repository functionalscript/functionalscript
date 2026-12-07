## Use one concrete NaNVM

**Priority:** P3
**Status:** wip

### Problem

NaNVM has one production implementation. Its public value types name the
production VM by default. Following
`Any<Naive>` leads through the `Any<A>` wrapper, `IVm`'s associated types
and `Naive(Unpacked<Naive>)` to reach the value. The Rust printer binds
`Naive` to `A` around each included module. Generated signatures use
`Any<A>`, and the serializer reaches through `A` for frames and function
groups. A change to the calling convention therefore touches the runtime,
the printers and the code that includes their output.
[VM interface](../src/vm/internal/mod.rs) · [Naive](../src/naive/mod.rs) ·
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

- [x] **Pin behavior at the public entry points.** The operator corpus,
  generated module fixtures and L0 proofs establish the behavioral baseline.
  The inspection cases run against production values and a probe that rejects
  transient clones and consuming unpacking. The concrete owned-string test
  checks the reference count during the borrow. Keep the probe's fallback
  literal-loader check separate because Naive borrows the static descriptor.
  [Inspection tests](../src/vm/any/inspection_test.rs) · [Concrete string](../src/naive/string.rs)
- [x] **Remove VM selection from the Rust module generator.** The corpus,
  harness and demos all use the same VM. Their include helper takes just the
  module name. The generated `A` binding is still needed by existing Rust
  signatures.
- [x] **Use concrete values in the harness runner.** The production VM is the
  default type parameter for `Any`, `Array` and `Module`. The runner takes a
  `Module` and an `Action`, and reports thrown values as `Any`. A compile-time
  assertion pins the inline size of the concrete value on the CI targets.
  [Value type](../src/vm/any/mod.rs) · [Harness runner](../../harness/src/lib.rs)
- [x] **Expose the production value types and literal descriptors.** Rust
  callers can name strings, bigints, objects, functions, unpacked values and
  static descriptors in signatures without naming a backend. The harness and
  literal-loading tests exercise these types.
- [ ] **Specialize the remaining value API.** Move `Unpacked`, strings,
  bigints, objects, functions and their conversions to concrete storage.
  Retire the transitional backend parameters as their consumers migrate.
  Preserve static literal descriptors, dynamic allocation identity, borrowed
  inspection, and owned unpacking. Check value size on the CI targets against
  the baseline for the representation being migrated.
- [ ] **Switch code generation and its consumers together.** Teach the Rust
  module printer, EDAG printer, serializer and corpus/fixture generators to
  emit concrete types and function constructors. Remove the enclosing
  `use ... as A` and update handwritten include sites and the compiler example
  so generated modules need no VM configuration from callers. Preserve
  borrowed compiled arguments, host calls, recursive function groups, captures,
  arity, text and thrown values. Regenerate with `npm run gen` and build the workspace,
  including the harness, host effects, `fjsrs` and demos. A generated module
  and its caller should compile without a backend alias or trait import.
- [x] **Specialize typed L0.** Builders, calls and the ABI adapter use the
  concrete NaNVM values. The IR host proofs exercise ownership, throws and
  traps through the WASM exports. Rust host callbacks still receive the
  production VM's internal function until the function representation moves.
  [L0 interface](./l0-interface.md) · [Runtime in the IR](../../../doc/sasha-gil/ir/runtime-in-ir.md)
- [ ] **Retire backend selection.** Remove `IVm`, its blanket
  `IStaticFunction` marker, and representation hooks whose only caller
  selected a backend. When removing the inspection probe, retain its clone
  and consuming-unpack checks on the concrete path.
  Retire its copy-by-default check with the generic loader it exercises.
  Keep independently useful generics such as container element types.
  Run Rust tests, Clippy, formatting and generator proofs, and exercise the
  supported targets in CI.
  A second generation pass should yield an empty diff.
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
