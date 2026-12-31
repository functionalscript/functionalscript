# Any64 on #4843

Both native executables use [#4843 at 69c544ae](https://github.com/functionalscript/functionalscript/commit/69c544aef1c430865aa0357acd89a88f499abb2a).
The #4799 build applies [the Any64 patch](../any64.patch). Both builds
include #4843's change to borrow immutable locals before computed operands.
This comparison isolates the layout change on that revision.
The [#4815 results](../members/) came from a separate run.

## Native compiler

| Compile `fjs/path/module.f.js` to Rust | #4843 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Elapsed time, s | 10.25 | 12.94 | +29.6% | 0/10 |
| Peak RSS, KiB | 18,322 | 16,582 | -8.9% | 10/10 |

Each column gives the median of ten samples. The paired change is the
median of the ten Any64/Any128 ratios minus one. A positive change means
more time or memory. The builds alternate first position in successive
pairs. [Each compiler process](path-serial.csv) ran alone on logical CPU 4.
Timing includes startup, input and output. Linux `wait4` supplied peak RSS.
The benchmark excludes generating and building the compiler itself.

Node generated 8,415,697 bytes of Rust from `fjs/stable.f.js` once
(SHA-256 `5276733292a71941d2bfd43c8565e82a2ce316fd20bdde7d86c6cf4845032a4a`).
Both builds used that source. The [output check](../compare_compiler.py)
reported the following.

```text
20 identical native outputs, 108053 bytes
matches Node after generated identifier renumbering
```

## Array indexing

[Source](../members/index_read.rs) · [Samples](index_read.csv)

Each sample times 4,194,304 calls to `view.dot(Index::Element(i))` on
a 1,024-element numeric array. The same deterministic sequence of 16,384
indices repeats 256 times after warmup. Mixed indices range from 0 through
2,047. The benchmark checks the first and last elements, the first miss,
`u32::MAX` and an empty array before timing. Times are ns per read.

| Case | #4843 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `hit` | 4.17 | 7.45 | +79.6% | 0/10 |
| `miss` | 3.70 | 6.11 | +61.9% | 0/10 |
| `mixed` | 7.94 | 11.62 | +47.6% | 1/10 |

These reads include dispatch, bounds checking and returning the borrowed
value or `undefined`. The standalone length loops below scan 65,536
different containers. Subtracting their times from these reads would
mix different memory access patterns.

## Demos and value operations

[Source](../slots/any_layout.rs) · [Samples](samples.csv) · [Demo memory](rss.csv)

Times are ns per element or call unless marked ms. Copying the vector
moves 8 MiB with Any64 and 16 MiB with Any128. The `slot_read` loop
visits the same six borrowed slots and converts each to a boolean.

| Case | #4843 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| Sort 100,000 integers, ms | 255.75 | 309.01 | +11.6% | 1/10 |
| Collatz below 30,000, ms | 221.11 | 277.16 | +22.8% | 2/10 |
| `clone_numbers` | 3.66 | 1.98 | -44.0% | 10/10 |
| `sum_any` | 6.12 | 4.85 | -1.1% | 5/10 |
| `sum_views` | 4.67 | 4.85 | +9.3% | 4/10 |
| `copy_views` | 1.66 | 0.73 | -52.4% | 9/10 |
| `view_numbers` | 3.08 | 3.11 | +1.8% | 4/10 |
| `slot_read` | 3.62 | 4.14 | +14.2% | 2/10 |
| `mixed_bool` | 3.66 | 3.92 | +4.2% | 2/10 |
| `clone_mixed` | 4.50 | 3.28 | -32.7% | 10/10 |
| `array_length` | 0.29 | 2.50 | +776.3% | 0/10 |
| `string_length` | 0.28 | 2.29 | +620.0% | 0/10 |
| `call_captured` | 4.45 | 4.20 | -4.6% | 5/10 |
| `select_sibling` | 3.54 | 4.36 | +23.7% | 2/10 |
| `select_call` | 7.37 | 7.83 | +11.9% | 3/10 |

| Memory | #4843 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Demo peak RSS, KiB | 13,052 | 6,100 | -53.3% | 4/4 |

Four additional pairs ran the demos alone with `DEMOS_ONLY=1`. The driver
sampled Linux `VmHWM` every 10 ms. Both demo outputs passed their checks.

## Slot operations

[Source](../slots/slot_cost.rs) · [Samples](slot_cost.csv)

Times are ns per slot. The first two loops visit values and classify
types respectively. The remaining loops convert each slot to a boolean.

| Case | #4843 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `visit` | 1.29 | 0.74 | -43.3% | 10/10 |
| `classify` | 0.81 | 4.03 | +401.7% | 0/10 |
| `mixed` | 3.50 | 4.08 | +20.4% | 2/10 |
| `scalar` | 3.65 | 3.20 | -13.9% | 10/10 |
| `number` | 3.44 | 2.27 | -33.2% | 10/10 |
| `boolean` | 3.07 | 3.13 | +2.8% | 4/10 |
| `undefined` | 3.03 | 3.20 | +6.4% | 3/10 |
| `string` | 2.97 | 3.09 | +4.2% | 2/10 |
| `array` | 2.95 | 3.25 | +11.4% | 0/10 |
| `bigint` | 3.00 | 5.05 | +71.5% | 0/10 |

## Reproduction

Follow the [#4810 procedure](../slots/README.md#reproduction) with
`69c544aef1c430865aa0357acd89a88f499abb2a` in both worktrees.
Use the same two demo examples. For indexing, copy `../members/index_read.rs`
to `nanvm/lib/examples/` in both trees and run
`cargo build --offline --release -p nanvm-lib --example index_read`.
Run each release example on CPU 4 in ten alternating pairs. This run
used an Intel Xeon Platinum 8573C, Linux x86-64, Rust 1.100.1 and
Node 26.10.0. Node generated the compiler on other CPUs during the
example measurements. All compiler timings came after the builds finished.
