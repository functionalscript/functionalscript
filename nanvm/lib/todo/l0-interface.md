## Implement the L0 interface in NaNVM

**Priority:** P2
**Status:** wip

### Interface

L0 provides a target for compiled low-level code through the `fjs:l0`
imports. JavaScript and Rust hosts implement the same observable operations
and misuse traps. The Rust implementation has three layers.
[L0 design](../../../doc/sasha-gil/wasm/l0-design.md)

1. The typed Rust interface operates on concrete `Any` values, `u32`
   indices, slices and builders. Calls return `Result`. Rust ownership
   handles duplication and release. [Typed L0](../src/l0/mod.rs)
2. The handle ABI encodes a value as an `i64` NaN box. Numbers and
   immediate constants are inline. References address the handle table.
   Builders have `i32` handles, and calls and throws cross an explicit
   ownership boundary. [Handle ABI](../src/l0/abi.rs)
3. The WebAssembly runtime exports L0, memory and table support. The IR's
   host loads it and dispatches compiled calls through an adapter module.
   [Wasm runtime](../../l0-wasm/src/lib.rs) · [IR host](../../../fjs/ir/l0/host/nanvm/module.mjs)

The wire encoding is independent of the size of Rust's `Any`. The ABI interns
distinct function source texts as `&'static str`, replacing an unpaired
surrogate with U+FFFD. Loader-owned regions and Rust's heap share the
linear memory. [ABI design](../../../doc/sasha-gil/ir/runtime-in-ir.md)

### Tasks

- [x] `nanvm_lib::l0`, the typed Rust L0, with tests that mirror
      the FunctionalScript view's proofs.
- [x] The ABI over handles, `nanvm_lib::l0::abi`.
- [x] NaNVM as a `.wasm` exporting L0:
      [`nanvm/l0-wasm`](../../l0-wasm/src/lib.rs), loaded by the IR's
      [NaNVM host](../../../fjs/ir/l0/host/nanvm/module.mjs), with calls
      through an adapter module (IR slice 12a).
- [x] A misuse's text kept for the host: `nanvm/l0-wasm`'s panic hook
      and `trap_text_length` / `trap_text_into` (IR slice 12b).
