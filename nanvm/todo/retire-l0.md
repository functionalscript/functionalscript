## Retire obsolete Rust L0

**Priority:** P1
**Status:** wip

Sasha approved S7 of [after-step-7.md](../../doc/sasha-gil/ir/after-step-7.md#s7-delete-the-rust-l0-crate-now-decision-2-small):
delete `nanvm/l0-wasm` and `nanvm/lib/src/l0`. Prerequisites #4533 and
#4540 are merged. NaNVM itself stays.

### Problem

The IR runtime no longer loads a Rust-built L0 WASM host. The crate
`nanvm/l0-wasm` and the ABI in `nanvm/lib/src/l0` remain in the tree
after that host was removed. Nothing in the JavaScript runtime, demos
or CI builds them.

### Tasks

- [x] Delete `nanvm/l0-wasm`, its Cargo workspace entry, `Cargo.lock`
      package, and `fjs/ci/cache/inputs/module.f.js` workspace path;
      regenerate with `npm run gen`. Keep `nanvm/lib/src/l0` for this
      step.
- [ ] Delete `nanvm/lib/src/l0`, `pub mod l0`, and the one
      `inspection_test.rs` use of `l0::kind`. Delete this file when
      that step lands.

### Not this

NaNVM's VM, generated Rust, and Sergey's unrelated Rust work.
