## Separate IR composition from runtime and target policy

**Priority:** P4
**Status:** wip — W4 typed composition plan (design and scratch validation)

### Problem

The IR data model includes WASM carriers, ABI names, instruction
interfaces and literal encodings. Some are legitimate low-level
representation choices; others bind a particular target or runtime.
The [linker](../from_fast/link/module.f.js) contains a reusable-looking
reachability and renaming operation (`merged`) alongside FJS-specific
linking, rooting and crossing. The current `Defines` model names one
defining interface, and `linkAny` refuses a program that already defines
a type. Independent runtime components may need more than that.

### Tasks

- [ ] Classify integer and float semantics, carrier widths, code
      values, literal construction, memory instructions and ABI
      bindings as semantic, representation or target obligations.
- [ ] Examine the generic linking operation and its assumptions:
      signature compatibility, names, initialization order, hook
      reachability and multiple defining interfaces. Distinguish
      actual checks from assumptions made by the FAST producer.
- [ ] Use two small independently authored IR components to identify
      a concrete composition limitation. Distinguish binding independently
      emitted WASM modules through their ABI from linking IR before emission;
      success at one boundary does not establish support at the other. Keep FJS-specific rooting,
      crossing and runtime selection outside any proposed generic
      operation.
- [ ] Propose a focused extraction or contract change only where
      the example warrants it. Defer a general backend abstraction
      until a second target experiment establishes requirements.

### Findings so far

[Independent IR examples](./independent-ir-examples.md#findings),
with proofs: the ABI checks only WASM types, not ownership (finding 4);
constants are silent before `init` and do not cross the ABI (5, 6);
`link` composes L1 only (7).

### Related

- [IR definition](../../../doc/sasha-gil/ir/definition.md): binding,
  layout and stages are distinct questions.
- [Modular runtime](../../../doc/sasha-gil/wasm/modular-runtime.md):
  compatible implementation choices.
- [Independent IR examples](./independent-ir-examples.md).
