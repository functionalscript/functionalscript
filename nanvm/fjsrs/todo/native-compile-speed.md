## Compile as fast natively as on Node

**Priority:** P2
**Status:** open

### Problem

[`fjsrs`](../README.md) runs the compiler, and runs it slower than Node
does.

Measured on a 4-core x64 Linux host, the whole `fjs` program compiled to
Rust and built with `--release`, before thin link-time optimization:

| Workload | Node | Native |
| --- | --- | --- |
| `compile fjs/module.f.js out.rs` | 98 s | 553 s |
| `compile` of a 200 KB module to Rust | 2.3 s | 3.6 s |

A sampled profile of the first, 27,120 samples with call stacks, against
Node's `--cpu-prof` of the same run:

| Part | Node | Native |
| --- | --- | --- |
| `bindingError` and `withinScope` of [`fjs/edag/analysis`](../../../fjs/edag/analysis/module.f.js) | 24 s | 275 s |
| Everything else | 74 s | 278 s |

The first part is one loop, `while (i !== root && i !== -1) { i =
scope[Number(i)] }`, which a JIT makes a few instructions. It is run once
for every function over every node, which is a cost on every host and a
question for the compiler, not for this file. What it shows here is the
price of a generic operation: its native time is 42% comparison and boolean
conversion, 31% the indexed read and 21% number conversion, and no
allocation.

That loop alone, compiled by `fjs compile` and timed over a million
entries:

| Rust | Time |
| --- | --- |
| As generated | 1133 ms |
| Conditions as Rust `bool` | 796 ms |
| As generated, with link-time optimization | 486 ms |
| The same, with an indexed read that tries an array and an integer first | 288 ms |
| Node | 165 ms |

Outside the loop, 28% of the native time is `malloc`, `free` and the
teardown of containers: array and object literals, object and array
spreads, method calls. Node's collector takes a tenth of its run for the
same work.

### Proposal

- Inline the VM's operations into generated code. Thin link-time
  optimization does it for a whole build; `#[inline]` on the small hot
  operations of `nanvm-lib` would do it in any build.
- Read `a[Number(i)]` through a path that tries an array and an integral
  number first, and falls back to the general read. `View::dot` decides
  among every type and checks the index with `fract`, a call into `libm`.
- Write a condition as a Rust `bool`. The generator writes
  `Any::logical_and(strict_ne(a, b), || strict_ne(a, c)).view().to_boolean()`
  where `a.strict_ne(b) && a.strict_ne(c)` is the same test. Inlining
  removes most of the difference, so this matters in a build without it.
- Measure allocation after those: which literals and spreads the generated
  code builds and drops at once.

### Tasks

- [ ] Inline the VM's operations into a generated program.
- [ ] Give the Rust writer an indexed read for an array and a number.
- [ ] Write conditions as `bool` where the value is only tested.
- [ ] Profile allocation in a native compile.

### Related

- [console-program](../../lib/todo/console-program.md), which this is a step of.
- [allocation-free calls](../../lib/todo/allocation-free-calls.md) and
  [integer values](../../lib/todo/integer-values.md).
