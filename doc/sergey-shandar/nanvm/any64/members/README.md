# Any64 on #4815

Both native executables use [#4815 at ca8dd868](https://github.com/functionalscript/functionalscript/commit/ca8dd86815b9535ef0bd5d27c3edd855c65173ce).
The #4799 build applies [the Any64 patch](../any64.patch). Both include
borrowed native member arguments. This comparison measures the effect of
changing the value layout within #4815. The [#4810 measurements](../slots/)
came from a separate run.

## Native compiler

| Compile `fjs/path/module.f.js` to Rust | #4815 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Elapsed time, s | 10.11 | 12.98 | +28.6% | 0/10 |
| Peak RSS, KiB | 18,314 | 16,852 | -8.0% | 10/10 |

Each column gives the median of ten samples. The paired change is the
median of the ten Any64/Any128 ratios minus one. A positive change means
more time or memory. The builds alternate first position in successive
pairs. [Each compiler process](path-serial.csv) ran alone on logical CPU 4.
Timing includes startup, input and output. Linux `wait4` supplied peak RSS.
The benchmark excludes generating and building the compiler itself.

Node generated 8,419,855 bytes of Rust from `fjs/stable.f.js` once
(SHA-256 `aa6dd3b87a007bcc1d10256f460b8e3b0fc522b680e7e658cc78999a5ffd28f7`).
Both builds used that source. The [output check](../compare_compiler.py)
reported the following.

```text
20 identical native outputs, 108268 bytes
matches Node after generated identifier renumbering
```

## Array indexing

[Source](index_read.rs) · [Samples](index_read.csv)

Each sample times 4,194,304 calls to `view.dot(Index::Element(i))` on
a 1,024-element numeric array. The same deterministic sequence of 16,384
indices repeats 256 times after warmup. Mixed indices range from 0 through
2,047. The benchmark checks the first and last elements, the first miss,
`u32::MAX` and an empty array before timing. Times are ns per read.

| Case | #4815 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `hit` | 3.94 | 7.80 | +97.0% | 0/10 |
| `miss` | 3.71 | 6.54 | +92.5% | 0/10 |
| `mixed` | 9.44 | 12.16 | +38.7% | 0/10 |

These reads include dispatch, bounds checking and returning the borrowed
value or `undefined`. The standalone length loops below scan 65,536
different containers. Subtracting their times from these reads would
mix different memory access patterns.

## Demos and value operations

[Source](../slots/any_layout.rs) · [Samples](samples.csv) · [Demo memory](rss.csv)

Times are ns per element or call unless marked ms. Copying the vector
moves 8 MiB with Any64 and 16 MiB with Any128. The `slot_read` loop
visits the same six borrowed slots and converts each to a boolean.

| Case | #4815 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| Sort 100,000 integers, ms | 263.40 | 283.65 | +11.2% | 3/10 |
| Collatz below 30,000, ms | 242.42 | 295.18 | +20.3% | 0/10 |
| `clone_numbers` | 3.48 | 1.76 | -53.1% | 10/10 |
| `sum_any` | 4.77 | 4.83 | -0.8% | 6/10 |
| `sum_views` | 4.59 | 4.68 | +0.1% | 5/10 |
| `copy_views` | 1.61 | 0.70 | -54.6% | 10/10 |
| `view_numbers` | 3.22 | 3.15 | +1.3% | 4/10 |
| `slot_read` | 3.83 | 3.97 | +3.6% | 3/10 |
| `mixed_bool` | 3.65 | 3.75 | +4.5% | 2/10 |
| `clone_mixed` | 4.78 | 3.47 | -24.4% | 10/10 |
| `array_length` | 0.30 | 2.50 | +738.5% | 0/10 |
| `string_length` | 0.29 | 1.87 | +524.8% | 0/10 |
| `call_captured` | 3.98 | 4.68 | +19.3% | 0/10 |
| `select_sibling` | 3.49 | 4.80 | +38.3% | 1/10 |
| `select_call` | 7.37 | 9.39 | +27.7% | 0/10 |

| Memory | #4815 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Demo peak RSS, KiB | 13,092 | 6,088 | -53.5% | 4/4 |

Four additional pairs ran the demos alone with `DEMOS_ONLY=1`. The driver
sampled Linux `VmHWM` every 10 ms. Both demo outputs passed their checks.

## Slot operations

[Source](../slots/slot_cost.rs) · [Samples](slot_cost.csv)

Times are ns per slot. The first two loops visit values and classify
types respectively. The remaining loops convert each slot to a boolean.

| Case | #4815 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `visit` | 1.33 | 0.75 | -44.0% | 10/10 |
| `classify` | 0.84 | 3.31 | +295.4% | 0/10 |
| `mixed` | 3.61 | 3.70 | +1.5% | 4/10 |
| `scalar` | 3.69 | 2.99 | -18.7% | 9/10 |
| `number` | 3.48 | 2.75 | -19.8% | 10/10 |
| `boolean` | 2.99 | 2.84 | -4.9% | 7/10 |
| `undefined` | 3.11 | 2.74 | -11.9% | 9/10 |
| `string` | 3.02 | 3.16 | +3.6% | 4/10 |
| `array` | 3.14 | 2.93 | -7.8% | 8/10 |
| `bigint` | 3.01 | 5.26 | +76.1% | 0/10 |

## Reproduction

Follow the [#4810 procedure](../slots/README.md#reproduction) with
`ca8dd86815b9535ef0bd5d27c3edd855c65173ce` in both worktrees.
Use the same two demo examples. For indexing, copy `index_read.rs`
to `nanvm/lib/examples/` in both trees and run
`cargo build --offline --release -p nanvm-lib --example index_read`.
Run each release example on CPU 4 in ten alternating pairs. This run
used an Intel Xeon Platinum 8573C, Linux x86-64, Rust 1.100.1 and
Node 26.10.0. Node generated the compiler on other CPUs during the
example measurements. All compiler timings came after the builds finished.
