## Stack-safe destruction of nested VM values

**Priority:** P4
**Status:** on-hold

### Problem

The runtime releases containers through ordinary Rust reference counting. Dropping
the last reference to a container releases its children recursively, so a
value built iteratively can still overflow the stack when it is destroyed.
The process aborts; this cannot be converted into a language-level throw by
`sandbox`.

The following Rust program builds nested arrays on a small stack and drops
them. To reproduce locally, place it in
`nanvm/lib/examples/deep-value-drop.rs` and run
`cargo run -p nanvm-lib --example deep-value-drop` from the repository root.
Run it in a separate process because a stack overflow aborts the process.

```rust
use nanvm_lib::vm::{Any, Nullish, ToAny, ToArray};

fn main() {
    std::thread::Builder::new()
        .stack_size(256 * 1024)
        .spawn(|| {
            let value: Any = (0..100_000)
                .fold(Nullish::Null.to_any(), |a, _| [a].to_array().to_any());
            drop(value);
        })
        .unwrap()
        .join()
        .unwrap();
}
```

The chosen depth is a stress input, not a portable failure threshold. The
available stack, build profile, and platform affect where destruction fails.

### Proposal

Investigate reclamation in the concrete runtime once a workload needs a
greater supported depth. An explicit work list, bounded recursion or a
different ownership model are possible approaches. The representation also
has to release shared subtrees and captured frames correctly.
[Storage](../src/vm/storage/README.md)

### Tasks

- [ ] Specify the depth guarantee and behavior during thread teardown and
      allocation failure.
- [ ] Implement the chosen reclamation strategy in the runtime.
- [ ] Exercise ordinary destruction, consuming reads and early errors for
      arrays, objects and captured frames. Include shared references and
      multiple deep children. Keep crash probes in a separate process.
- [ ] Measure ordinary-value costs against the current implementation and
      verify the guarantee on supported targets.

### Related

- [PR #2520](https://github.com/functionalscript/functionalscript/pull/2520) —
  earlier investigation of a thread-local trampoline in the former reference VM.
- [array-deep-nesting](./array-deep-nesting.md) — recursive shared operations;
  stack-safe destruction does not make these walks stack-safe.
- [131-non-panicking-allocator](./131-non-panicking-allocator.md) — allocation
  failure handling.
- [stack-safety](../../../fjs/edag/todo/stack-safety.md) — stack use in EDAG
  processing.
