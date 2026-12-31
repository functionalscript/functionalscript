# Any64 on #4856

Both native executables use [#4856 at 274fac2e](https://github.com/functionalscript/functionalscript/commit/274fac2ea55795430fca6add067ac2e5a50a5885).
The #4799 build applies [the Any64 patch](../any64.patch). Both builds
include #4856's change to borrow loop snapshots until terminal writes.
This comparison isolates the layout change on that revision.
The [#4850 results](../moves/) came from a separate run.

## Native compiler

| Compile `fjs/path/module.f.js` to Rust | #4856 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Elapsed time, s | 10.00 | 13.43 | +33.0% | 0/10 |
| Peak RSS, KiB | 18,002 | 16,370 | -9.2% | 10/10 |

Any64 took 22.4% to 48.2% more time across the ten pairs and used
7.3% to 9.7% less peak memory. Its paired time overhead was close to
the 32.5% measured on #4850 in a separate run.

Each column gives the median of ten samples. The paired change is the
median of the ten Any64/Any128 ratios minus one. A positive change means
more time or memory. The builds alternate first position in successive
pairs. [Each compiler process](path-serial.csv) ran alone on logical CPU 4.
Timing includes startup, input and output. Linux `wait4` supplied peak RSS.
The benchmark excludes generating and building the compiler itself.

Node generated 8,372,235 bytes of Rust from `fjs/stable.f.js` once
(SHA-256 `9981532722268bae18abb8c1e7fbcbee8f526365c7b3b27d5c0e803cf9be310f`).
Both builds used that source. The [output check](../compare_compiler.py)
reported the following.

```text
20 identical native outputs, 107228 bytes
matches Node after generated identifier renumbering
```

## Example timings

Each case below uses 40 alternating pairs. The last column counts pairs
where Any64 finished faster. Changes use the median of paired ratios,
which can differ from the ratio of the two displayed medians.

Copying a vector of views took 54.9% less time with Any64. It won
39 of 40 pairs. In-bounds array reads took 94.8% more time with
Any64 and were slower in every pair. Mixed-slot boolean conversions
were less consistent. The paired changes were +8.0% for `slot_read`
and +0.4% for `mixed` in the separate slot example.

## Array indexing

[Source](../members/index_read.rs) · [Samples](index_read.csv)

Each sample times 4,194,304 calls to `view.dot(Index::Element(i))` on
a 1,024-element numeric array. The same deterministic sequence of 16,384
indices repeats 256 times after warmup. Mixed indices range from 0 through
2,047. The benchmark checks the first and last elements, the first miss,
`u32::MAX` and an empty array before timing. Times are ns per read.

| Case | #4856 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `hit` | 4.45 | 8.66 | +94.8% | 0/40 |
| `miss` | 4.00 | 5.56 | +35.9% | 2/40 |
| `mixed` | 8.33 | 11.55 | +37.6% | 1/40 |

These reads include dispatch, bounds checking and returning the borrowed
value or `undefined`. The standalone length loops below scan 65,536
different containers. Subtracting their times from these reads would
mix different memory access patterns.

## Demos and value operations

[Source](../slots/any_layout.rs) · [Samples](samples.csv) · [Demo memory](rss.csv)

Times are ns per element or call unless marked ms. Copying the vector
moves 8 MiB with Any64 and 16 MiB with Any128. The `slot_read` loop
visits the same six borrowed slots and converts each to a boolean.

| Case | #4856 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| Sort 100,000 integers, ms | 286.25 | 316.35 | +9.3% | 9/40 |
| Collatz below 30,000, ms | 271.37 | 319.41 | +14.5% | 8/40 |
| `clone_numbers` | 4.36 | 2.18 | -48.1% | 39/40 |
| `sum_any` | 4.84 | 5.06 | +5.8% | 17/40 |
| `sum_views` | 5.11 | 5.02 | +2.3% | 18/40 |
| `copy_views` | 1.85 | 0.81 | -54.9% | 39/40 |
| `view_numbers` | 3.32 | 3.42 | +1.4% | 18/40 |
| `slot_read` | 3.87 | 4.16 | +8.0% | 14/40 |
| `mixed_bool` | 3.52 | 4.01 | +10.1% | 13/40 |
| `clone_mixed` | 5.31 | 3.88 | -27.0% | 36/40 |
| `array_length` | 0.32 | 2.80 | +764.8% | 0/40 |
| `string_length` | 0.32 | 2.85 | +732.7% | 0/40 |
| `call_captured` | 4.58 | 4.14 | -12.6% | 29/40 |
| `select_sibling` | 3.58 | 4.90 | +43.8% | 6/40 |
| `select_call` | 7.38 | 9.01 | +24.4% | 5/40 |

| Memory | #4856 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Demo peak RSS, KiB | 13,026 | 6,048 | -53.3% | 4/4 |

Four additional pairs ran the demos alone with `DEMOS_ONLY=1`. The driver
sampled Linux `VmHWM` every 10 ms. Both demo outputs passed their checks.

## Slot operations

[Source](../slots/slot_cost.rs) · [Samples](slot_cost.csv)

Times are ns per slot. The first two loops visit values and classify
types respectively. The remaining loops convert each slot to a boolean.

| Case | #4856 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `visit` | 0.98 | 1.21 | +31.6% | 3/40 |
| `classify` | 0.82 | 3.84 | +385.7% | 0/40 |
| `mixed` | 3.94 | 4.01 | +0.4% | 18/40 |
| `scalar` | 3.85 | 3.40 | -14.8% | 36/40 |
| `number` | 3.40 | 2.33 | -32.4% | 39/40 |
| `boolean` | 3.34 | 3.26 | -2.6% | 25/40 |
| `undefined` | 3.40 | 3.32 | -2.9% | 23/40 |
| `string` | 3.46 | 3.50 | +2.4% | 16/40 |
| `array` | 3.38 | 3.27 | -3.5% | 26/40 |
| `bigint` | 3.43 | 4.46 | +26.0% | 3/40 |

## Reproduction

Follow the [#4810 procedure](../slots/README.md#reproduction) with
`274fac2ea55795430fca6add067ac2e5a50a5885` in both worktrees.
Use the same two demo examples. For indexing, copy `../members/index_read.rs`
to `nanvm/lib/examples/` in both trees and run
`cargo build --offline --release -p nanvm-lib --example index_read`.
Run each release example on CPU 4 in 40 alternating pairs. This run
used an Intel Xeon Platinum 8573C, Linux x86-64, Rust 1.100.1 and
Node 26.10.0. Node generated the compiler on other CPUs during the
example measurements. All compiler timings came after the builds finished.
