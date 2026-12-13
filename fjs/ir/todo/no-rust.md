## A runtime with no Rust

**Priority:** P2
**Status:** wip — 2026-12-07 plan updated, combined budget verification in progress

### Problem

Default programs still depend on NaNVM for host calls, value crossings,
ownership and loader services. The goal is a [runtime written in the
IR](../../../doc/sasha-gil/ir/runtime-in-ir.md) that can run without a
Rust module. A benchmark can make no NaNVM calls and still require its
imports at instantiation.

### Proposal

A roadmap note, [`no-rust.md`](../../../doc/sasha-gil/ir/no-rust.md), with
every dependency that remains (classified Hard / temporary fork / test /
doc), the import budget that measures it, and the order of the remaining
steps.

### Tasks

- [x] The roadmap note
- [x] The import budget and its proof
- [x] Inventory refresh against the live budget (2026-12-06)
- [ ] Verify the [projected budgets](../../../doc/sasha-gil/ir/no-rust.md#remaining-preference-order)
      against the combined revision, including admission and startup.
- [x] Implement [number conversions](./number-rows-in-ir.md) on the default
      IR path (#4405, #4406, #4413, #4416), with host proofs.
- [ ] Verify number-row imports and check [bigint residuals](./bigint-in-ir.md)
      beyond the benchmark inputs.
- [x] Consolidate [the loader](../l0/host/todo/one-loader.md) and supply
      memory, table and trap services independently (no-Rust 7e).
- [ ] Follow [step 7](../../../doc/sasha-gil/ir/no-rust.md#the-order)
      through host calls, throws, heap recovery and removal of crossings.
      Step 7a's inventory and the decisions it asks for:
      [host-boundary-inventory.md](../../../doc/sasha-gil/ir/host-boundary-inventory.md);
      its defect, now fixed, is
      [host-held-roots.md](../../../doc/sasha-gil/ir/host-held-roots.md).
- [ ] Demonstrate standalone execution and settle the optional test host.
