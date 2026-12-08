## A runtime with no Rust

**Priority:** P2
**Status:** wip — roadmap inventory refreshed 2026-12-06; remaining steps below

### Problem

An IR program still depends on NaNVM's Rust `.wasm` for the Hard surfaces
listed in [`no-rust.md`](../../../doc/sasha-gil/ir/no-rust.md): Ref,
crossing makers, host call / throw / brackets, memory / `data_base`,
Native number rows, bigint fallbacks (zero-divisor and host operands),
remaining `make_bigint` on long / container / Native-fallback paths, and
host objects at entry. Temporary forks (`withHeap`, mixed String
surfaces, `linkCrossing`) stay until step 7. The goal set on 2026-11-21 is
a runtime written in the IR itself
([runtime-in-ir.md](../../../doc/sasha-gil/ir/runtime-in-ir.md)).

### Proposal

A roadmap note, [`no-rust.md`](../../../doc/sasha-gil/ir/no-rust.md), with
every dependency that remains (classified Hard / temporary fork / test /
doc), the import budget that measures it, and the order of the remaining
steps.

### Tasks

- [x] The roadmap note
- [x] The import budget and its proof
- [x] Inventory refresh against the live budget (2026-12-06)
- [ ] The remaining steps of the note's [order](../../../doc/sasha-gil/ir/no-rust.md#the-order),
      each its own stack of PRs
      - done: step 2 [heap-containers.md](./heap-containers.md) (host-objects follow-up open)
      - done: step 3 [functions-in-ir.md](./functions-in-ir.md) (throw deferred to step 7)
      - done: step 4 literals (#4315; [runtime-in-ir.md `s` bit](../../../doc/sasha-gil/ir/runtime-in-ir.md#open-questions))
      - done: seal / [addressless.md](../../../doc/sasha-gil/ir/addressless.md) (A1–A5); parked edges [addressless-pack-edges.md](./addressless-pack-edges.md)
      - next preference order: checker refinement ([comparison-refinement.md](../../../doc/sasha-gil/ir/comparison-refinement.md)), then host objects + [bigint-in-ir.md](./bigint-in-ir.md) budget close + [number-rows-in-ir.md](./number-rows-in-ir.md), then step 7 ([one-loader.md](../l0/host/todo/one-loader.md))
