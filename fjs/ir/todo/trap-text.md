## A reason for every trap of the IR

**Priority:** P2
**Status:** in progress

Sasha, 2026-12-14: C3 of [host-contract.md](../../../doc/sasha-gil/ir/host-contract.md#7-decisions)
picked A for the contract now (R8: a trap of the IR has no reason) and
asked that option B be planned: this task.

### Problem

An IR misuse or a failed check (`misuse(reason)`) is a bare
`unreachable`. The host gets the engine's `RuntimeError: unreachable` and
nothing else: 179 such sites in the runtime, of 28 reasons, and none
says which. NaNVM's host had `trap_text` (slice 12b); it went with
NaNVM. [after-step-7.md](../../../doc/sasha-gil/ir/after-step-7.md) S3
lists trap text in the minimal platform.

### Task

- Each trap site stores a reason code into the Heap's meta (one
  `i32.store` of a constant) before its `unreachable`, only on the
  failing path.
- The emitter writes the table of codes to reasons into a custom section,
  as it writes `fjs.layout`.
- The Heap exports `heap.trap_reason`; the host reads it after a trap
  with nothing thrown and gives the text of the reason, and the contract
  (host-contract.md R8 and §4) names the export.
- Report code size and the S1 benchmark timings against main: the
  success path must not slow down.

### Decisions and state

- **Where the code lives** (Sasha, 2026-12-19): a module global,
  `trap_reason`, a mutable `i32` that the module exports; not the Heap's
  meta, whose address `init` sets, so a site outside the Heap could not
  store a constant there.
- **A code is a site**: the function that holds the trap and its reason,
  numbered from 1 in the order of the functions; the `fjs.traps` custom
  section ([codec](../wasm/traps/module.f.js)) holds the table. A read of
  a guarded constant before `init` is a site too.
- **Cost** (2026-12-19, `benchmark.run.mjs table B`, Node 26, medians of
  8 runs): any instruction before a trap's `unreachable` slows 6 of the 10
  programs by 3 to 7%, a `global.set` or a call of a shared `trap(code)`
  alike, while as many bytes of `nop` cost nothing: V8 compiles a branch
  that holds only an `unreachable` as a cheap conditional trap. So the
  emitter stores codes only where `emit`'s `reasons` asks (a debug
  build); a release build is byte for byte as before. Whether release
  builds pay for reasons too is Sasha's call.
- Step 1: emitter option and codec. Step 2: the host gives the text, the
  debug builds turn `reasons` on, and the contract (R8, §4) names the
  export.

### Not this

A map of code offsets to reasons read from the engine's stack text
(C3's option C): stack formats differ by engine.
