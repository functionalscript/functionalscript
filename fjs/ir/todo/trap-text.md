## A reason for every trap of the IR

**Priority:** P2
**Status:** open

Sasha, 2026-12-14: C3 of [host-contract.md](../../../doc/sasha-gil/ir/host-contract.md#7-open-decisions)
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

### Not this

A map of code offsets to reasons read from the engine's stack text
(C3's option C): stack formats differ by engine.
