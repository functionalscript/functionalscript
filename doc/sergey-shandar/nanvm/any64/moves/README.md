# Any64 on #4850

Both native executables use [#4850 at 129e1d93](https://github.com/functionalscript/functionalscript/commit/129e1d93330f7a62458b0fe14247a03cf38f00c4).
The #4799 build applies [the Any64 patch](../any64.patch). Both builds
include #4850's last-use moves and the separate ownership analysis module.
The [#4843 results](../immutable/) came from a separate run.

## Native compiler

| Compile `fjs/path/module.f.js` to Rust | #4850 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Elapsed time, s | 9.77 | 12.88 | +32.5% | 0/10 |
| Peak RSS, KiB | 18,148 | 16,482 | -9.0% | 10/10 |

Each column gives the median of ten samples. The paired change is the
median of the ten Any64/Any128 ratios minus one. A positive change means
more time or memory. The builds alternate first position in successive
pairs. [Each compiler process](path-serial.csv) ran alone on logical CPU 4.
Timing includes startup, input and output. Linux `wait4` supplied peak RSS.
The benchmark excludes generating and building the compiler itself.

Node generated 8,380,658 bytes of Rust from `fjs/stable.f.js` once
(SHA-256 `a17bc0ce422a9a776b4912be9ec0c94a7128f2c692c96bd3bc8d6d9c0a54c31e`).
Both builds used that source. The [output check](../compare_compiler.py)
reported the following.

```text
20 identical native outputs, 107371 bytes
matches Node after generated identifier renumbering
```

## Earlier compiler run on #4850

Before the ownership module split, we ran the same compiler protocol on
[50680f3d](https://github.com/functionalscript/functionalscript/commit/50680f3db6a14a143da373955ab3b3162f886704).
The [ten pairs](path-before-split.csv) gave 10.46 s versus 14.53 s (+38.3%)
and 18,022 KiB versus 16,542 KiB (−8.5%). The 20 outputs agreed byte for
byte and matched Node after identifier renumbering. Each run compares
layouts within a revision. Differences across runs include timing noise.

## Reading the example results

We ran the Rust examples at `50680f3d`. The next commit changed only
two FunctionalScript serializer files. The VM, examples and their Cargo
inputs are identical at both revisions.

The following timing tables include 40 alternating pairs per case.
The first ten pairs were noisy, so we added 30 pairs and retained all
samples. Each change uses the median of paired ratios. The last column
counts pairs in which Any64 took less time.

Copying a vector of views was faster with Any64 in 39 of 40 pairs.
In-bounds reads went the other way in 39 of 40 pairs. Mixed-slot boolean
conversion was less consistent. Any64 won 19 of 40 pairs in `slot_read` with a
+1.8% median change. In `mixed`, Any64 won 10 of 40 pairs at +6.9%.

## Array indexing

[Source](../members/index_read.rs) · [Samples](index_read.csv)

Each sample times 4,194,304 calls to `view.dot(Index::Element(i))` on
a 1,024-element numeric array. The same deterministic sequence of 16,384
indices repeats 256 times after warmup. Mixed indices range from 0 through
2,047. The benchmark checks the first and last elements, the first miss,
`u32::MAX` and an empty array before timing. Times are ns per read.

| Case | #4850 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `hit` | 5.27 | 9.29 | +80.7% | 1/40 |
| `miss` | 4.67 | 5.70 | +21.0% | 5/40 |
| `mixed` | 9.66 | 12.93 | +34.6% | 3/40 |

These reads include dispatch, bounds checking and returning the borrowed
value or `undefined`. The standalone length loops below scan 65,536
different containers. Subtracting their times from these reads would
mix different memory access patterns.

## Demos and value operations

[Source](../slots/any_layout.rs) · [Samples](samples.csv) · [Demo memory](rss.csv)

Times are ns per element or call unless marked ms. Copying the vector
moves 8 MiB with Any64 and 16 MiB with Any128. The `slot_read` loop
visits the same six borrowed slots and converts each to a boolean.

| Case | #4850 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| Sort 100,000 integers, ms | 302.05 | 318.51 | +6.4% | 10/40 |
| Collatz below 30,000, ms | 270.27 | 319.07 | +17.7% | 5/40 |
| `clone_numbers` | 4.84 | 2.14 | -52.6% | 38/40 |
| `sum_any` | 5.68 | 5.50 | -3.9% | 22/40 |
| `sum_views` | 5.58 | 5.57 | -5.7% | 22/40 |
| `copy_views` | 1.96 | 0.80 | -56.8% | 39/40 |
| `view_numbers` | 3.82 | 3.64 | -2.1% | 22/40 |
| `slot_read` | 4.49 | 4.67 | +1.8% | 19/40 |
| `mixed_bool` | 4.22 | 4.33 | +7.0% | 15/40 |
| `clone_mixed` | 5.78 | 4.01 | -29.6% | 36/40 |
| `array_length` | 0.35 | 2.87 | +749.3% | 0/40 |
| `string_length` | 0.35 | 2.60 | +626.6% | 0/40 |
| `call_captured` | 4.79 | 4.84 | +3.7% | 19/40 |
| `select_sibling` | 4.04 | 5.23 | +28.2% | 5/40 |
| `select_call` | 8.03 | 9.01 | +13.4% | 11/40 |

| Memory | #4850 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Demo peak RSS, KiB | 12,990 | 6,064 | -53.3% | 4/4 |

Four additional pairs ran the demos alone with `DEMOS_ONLY=1`. The driver
sampled Linux `VmHWM` every 10 ms. Both demo outputs passed their checks.

## Slot operations

[Source](../slots/slot_cost.rs) · [Samples](slot_cost.csv)

Times are ns per slot. The first two loops visit values and classify
types respectively. The remaining loops convert each slot to a boolean.

| Case | #4850 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `visit` | 1.21 | 0.88 | -27.0% | 37/40 |
| `classify` | 1.08 | 3.59 | +226.1% | 0/40 |
| `mixed` | 4.27 | 4.57 | +6.9% | 10/40 |
| `scalar` | 4.39 | 3.87 | -11.6% | 34/40 |
| `number` | 3.75 | 3.44 | -3.7% | 30/40 |
| `boolean` | 3.65 | 3.71 | +1.1% | 18/40 |
| `undefined` | 3.72 | 3.48 | -6.2% | 30/40 |
| `string` | 3.63 | 3.94 | +9.7% | 10/40 |
| `array` | 3.62 | 3.60 | 0.0% | 20/40 |
| `bigint` | 3.74 | 5.55 | +50.2% | 1/40 |

## Reproduction

Follow the [#4810 procedure](../slots/README.md#reproduction) with
`129e1d93330f7a62458b0fe14247a03cf38f00c4` in both worktrees.
Use the same two demo examples. For indexing, copy `../members/index_read.rs`
to `nanvm/lib/examples/` in both trees and run
`cargo build --offline --release -p nanvm-lib --example index_read`.
Use `50680f3d` to reproduce the example builds.
Run each release example on CPU 4 in 40 alternating pairs. This run
used an Intel Xeon Platinum 8573C, Linux x86-64, Rust 1.100.1 and
Node 26.10.0. Node generated the compiler on other CPUs during the
example measurements. All compiler timings came after the builds finished.
