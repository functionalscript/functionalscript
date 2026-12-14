## A runtime with no Rust

**Priority:** P2
**Status:** wip — 2026-12-13 exit test run on main `cff4619f27`; the temporary forks are gone (S2 of the post-step-7 plan); the host's own contract is left (S3)

### Problem

Default programs depended on NaNVM for host calls, value crossings,
ownership and loader services; since no-Rust step 7 they run with no
Rust module, and only temporary forks are left. The goal is a [runtime written in the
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
- [x] Verify the [projected budgets](../../../doc/sasha-gil/ir/no-rust.md#remaining-preference-order)
      against the combined revision, including admission and startup
      (the [exit test](../../../doc/sasha-gil/ir/no-rust.md#december-13-the-exit-test), 2026-12-13).
- [x] Implement [number conversions](./number-rows-in-ir.md) on the default
      IR path (#4405, #4406, #4413, #4416), with host proofs.
- [x] Verify number-row imports and check [bigint residuals](./bigint-in-ir.md)
      beyond the benchmark inputs (no `fjs:l1-native` import is left since
      7d4, #4525; Native bigint fallbacks removed in 7e5c2, #4553).
- [x] Consolidate [the loader](../l0/host/todo/one-loader.md) and supply
      memory, table and trap services independently (no-Rust 7e).
- [x] Follow [step 7](../../../doc/sasha-gil/ir/no-rust.md#the-order)
      through host calls, throws, heap recovery and removal of crossings.
      Step 7a's inventory and the decisions it asks for:
      [host-boundary-inventory.md](../../../doc/sasha-gil/ir/host-boundary-inventory.md);
      its defect, now fixed, is
      [host-held-roots.md](../../../doc/sasha-gil/ir/host-held-roots.md).
- [x] Demonstrate standalone execution and settle the optional test host
      (the exit test; the NaNVM differential host ended with #4533).
- [x] Remove the temporary forks (S2 of
      [after-step-7.md](../../../doc/sasha-gil/ir/after-step-7.md)): the
      `containers: false` / `functions: false` opt-outs went in S2 step 1,
      `linkCrossing` in step 2a, the `nanvm_*` paths in step 2b, the
      strings-only Any of the program composition in step 3, and the host
      kind nibbles 4-7 of a program's Any in step 4 (nibble 8 stays for the
      host's functions). `make_string` and the host's cells of nibbles 4-7
      for modules with no IR heap go with S3's host contract.
- [ ] Give the JavaScript host a contract of its own (S3 of
      [after-step-7.md](../../../doc/sasha-gil/ir/after-step-7.md)): the
      minimal platform host (memory, table, `data_base` / `table_base`,
      trap text, and handles of the host's functions only), with
      `make_string` and the host's cells of nibbles 4-7 for modules with
      no IR heap settled there. Proposed in
      [host-contract.md](../../../doc/sasha-gil/ir/host-contract.md)
      (C1-C6 decided 2026-12-14; follow-up PRs in its §9). The file is deleted when this box closes.
