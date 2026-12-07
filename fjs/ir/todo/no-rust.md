## A runtime with no Rust

**Priority:** P2
**Status:** wip — roadmap note and import budget (the owner's pick, 2026-12-04)

### Problem

An IR program runs only on NaNVM's `.wasm`, which is Rust: every
reference, string literal, container, function value and bigint, and
eighteen of L1's native rows, are NaNVM's. The goal set on 2026-11-21 is a
runtime written in the IR itself
([runtime-in-ir.md](../../../doc/sasha-gil/ir/runtime-in-ir.md)), but no
note says what is left between today and a program that loads with no
NaNVM, in what order, or how to tell that a step moved closer.

### Proposal

A roadmap note, [`no-rust.md`](../../../doc/sasha-gil/ir/no-rust.md), with
every dependency that remains and the order of the steps, and an import
budget: a host proof that runs the benchmark programs, records which
`fjs:l0` and `fjs:l1-native` functions each one calls, and fails when a
program calls one its budget leaves out, or when the budget lists one the
program no longer calls, so the budget only shrinks.

### Tasks

- [x] The roadmap note
- [x] The import budget and its proof
- [ ] The steps of the note's [order](../../../doc/sasha-gil/ir/no-rust.md#the-order),
      each its own stack of PRs, once the owner picks
      - step 2: [heap-containers.md](./heap-containers.md)
      - step 3: [functions-in-ir.md](./functions-in-ir.md)
      - step 4: literals use short boxes and static IR string blocks
      - step 5: [number-rows-in-ir.md](./number-rows-in-ir.md)
      - step 6: [bigint-in-ir.md](./bigint-in-ir.md)
