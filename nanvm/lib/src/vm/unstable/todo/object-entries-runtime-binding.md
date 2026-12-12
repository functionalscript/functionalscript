## Reconcile Object.entries without a static runtime provider

**Priority:** P3
**Status:** open

### Problem

The represented executor answers `Object.entries` natively without a runtime.
Generated Rust links the accessor during module initialization. The canonical
runtime graph supplies the native function as `builtin_object_entries`.
Functions that read `Object.entries` capture that binding.

The minimal EDAG is:

```javascript
['()', ['Object.entries'], [['{}', [[':', 'a', 1]]]]]
```

The represented result without a runtime is `[['a', 1]]`. The remaining
contract question is whether the Rust compiler should also accept this graph
without a provider for the linked static. Object-spread validation uses the
canonical runtime for explicit `Object.entries` calls.

### Tasks

- [ ] Pin the intended missing-provider contract for this native-only static.
- [ ] Align the executor adapters and add a shared regression fixture.

### Related

- [Static reads](../mod.rs) — the unconditional runtime dispatch.
- [Static-function work](../../../../../../fjs/js/todo/runtime-static.md) — existing native admission and runtime-table contract.
