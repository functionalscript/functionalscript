## Use one concrete NaNVM

**Priority:** P3
**Status:** open

### Problem

NaNVM has one production implementation, yet a Rust caller needs a backend
type to name a string, an array, a thrown value, or a function. Following
`Any<Naive>` leads through the `Any<A>` wrapper, `IVm`'s associated types
and `Naive(Unpacked<Naive>)` to reach the value. The Rust printer's
`includedModule` already defaults to `Naive`, but its output still uses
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

- [ ] **Pin behavior at the public entry points.** Run the existing operator
  corpus, generated module fixtures and L0 proofs. Inventory the guarantees
  exercised by the test-only `InspectVm`, especially borrowed inspection
  without cloning or consuming a value. Carry those checks over to concrete
  values with focused test instrumentation where an output assertion cannot
  detect an extra clone. [Inspection tests](../src/vm/any/inspection_test.rs)
- [ ] **Give callers concrete values.** Specialize `Any`, `Unpacked`, strings,
  bigints, arrays, objects, functions and their conversions. Temporary aliases
  over the current storage can let consumers migrate in buildable steps.
  Preserve static literal descriptors, dynamic allocation identity, borrowed
  inspection, and owned unpacking. Check value size on the CI targets against
  the baseline for the representation being migrated.
- [ ] **Switch code generation and its consumers together.** Teach the Rust
  module printer, EDAG printer, serializer and corpus/fixture generators to
  emit concrete types and function constructors. Preserve borrowed compiled
  arguments, host calls, recursive function groups, captures, arity, text and
  thrown values. Regenerate with `npm run gen` and build the workspace,
  including the harness, host effects, `fjsrs` and demos. A generated module
  and its caller should compile without a backend alias or trait import.
- [ ] **Specialize typed L0 and retire backend selection.** Use the same
  concrete values in builders, calls and the ABI adapter. Run the IR host
  proofs against NaNVM's WASM exports, including ownership, throws and traps.
  Remove `IVm`, its blanket `IStaticFunction` marker, and representation
  hooks whose only caller selected a backend. Keep independently useful
  generics, such as container element types. Run Rust tests, Clippy and
  formatting, the generator proofs and CI across the supported targets.
  A second generation pass should yield an empty diff.
  [L0 interface](./l0-interface.md) · [Runtime in the IR](../../../doc/sasha-gil/ir/runtime-in-ir.md)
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
