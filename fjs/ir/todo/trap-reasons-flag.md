## Debug builds with trap reasons

**Priority:** P3
**Status:** open

### Problem

The emitter's `reasons` and the host's `trapped`
([host-contract.md R8](../../../doc/sasha-gil/ir/host-contract.md#5-rules))
make a trap of a debug build read as its site, `where: reason`. But no
build passes `reasons` yet: only proofs make a debug build, so a refusal of
the compiler run through WASM or of a benchmark program is still a bare
`unreachable`.

### Task

- A `--trap-reasons` flag in
  [compiler-wasm.mjs](../../../doc/sasha-gil/ir/compiler-wasm.mjs) and
  [benchmark.run.mjs](../../../doc/sasha-gil/ir/benchmark.run.mjs) that
  emits with `reasons`, and their runners pass a trap through the loader's
  `trapped`, so a run prints the site.
- Release builds stay as they are (Sasha, 2026-12-19): a store before
  `unreachable` slows 6 of 10 benchmark programs by 3 to 7%.
