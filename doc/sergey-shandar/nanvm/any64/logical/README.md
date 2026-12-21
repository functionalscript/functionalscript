# Any64 on #4859

Both native executables use [#4859 at d903e902](https://github.com/functionalscript/functionalscript/commit/d903e902baf573a27068fb44e132be0229517636).
The #4799 build applies [the Any64 patch](../any64.patch). Both builds
include #4859's change to borrow logical AND and OR operands and results.
This comparison isolates the layout change on that revision.
The [#4856 results](../loops/) came from a separate run.

## Native compiler

| Compile `fjs/path/module.f.js` to Rust | #4859 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Elapsed time, s | 12.58 | 16.03 | +26.9% | 0/10 |
| Peak RSS, KiB | 18,080 | 16,404 | -9.3% | 10/10 |

Any64 took 15.9% to 33.2% more time across the ten pairs and used
8.0% to 10.1% less peak memory.

Each column gives the median of ten samples. The paired change is the
median of the ten Any64/Any128 ratios minus one. A positive change means
more time or memory. The builds alternate first position in successive
pairs. [Each compiler process](path-serial.csv) ran alone on logical CPU 4.
Timing includes startup, input and output. Linux `wait4` supplied peak RSS.
The benchmark excludes generating and building the compiler itself.

Node generated 8,546,021 bytes of Rust from `fjs/stable.f.js` once
(SHA-256 `abf91e003324ddbcf704c8af931688d8a899ea47e2327457a08d6231b63d71aa`).
Both builds used that source. The [output check](../compare_compiler.py)
reported the following.

```text
20 identical native outputs, 107282 bytes
matches Node after generated identifier renumbering
```

## Earlier compiler run

PR #4859 incorporated parser changes while the first comparison was running.
We repeated compiler generation, both builds and all ten pairs on the merged
revision above. The two runs use separate samples.

On [5830cae4](https://github.com/functionalscript/functionalscript/commit/5830cae4eaa3b392c7b10f030c2fb5b9c0c415f3),
[ten pairs](path-before-merge.csv) gave 10.68 s versus 14.20 s (+32.7%)
and 17,750 KiB versus 16,342 KiB (−8.1%). The 20 native outputs were
byte-identical and matched Node after generated identifier renumbering.
Node began generating the next compiler on other cores during this earlier
run. Compare the layouts within each run.

## Example timings

The examples ran on [5830cae4](https://github.com/functionalscript/functionalscript/commit/5830cae4eaa3b392c7b10f030c2fb5b9c0c415f3).
The VM source, Cargo inputs and examples are identical on both revisions.


Each case below uses 40 alternating pairs. The last column counts pairs
where Any64 finished faster. Changes use the median of paired ratios,
which can differ from the ratio of the two displayed medians.

## Borrowed logical expressions

[Expression source](logical_select.rs) · [Samples](logical_select.csv) ·
[Control source](logical_control.rs) · [Control samples](logical_control.csv)

The first example uses #4859's borrowed expression
`((a && b) || c) === b`. The inputs are prebuilt VM strings. With
`a = "left"`, `b = "middle"` and `c = "fallback"`, it selects `b` and
compares it with itself. Setting either `a` or `b` to the empty string
selects `c` and compares strings of different lengths. Each example checks
the result and warms up for one million iterations before timing another
million. Times are ns per evaluation.

| Case | #4859 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `select_b` | 19.22 | 76.85 | +304.6% | 0/40 |
| `falsy_a` | 14.38 | 22.46 | +51.7% | 1/40 |
| `falsy_b` | 15.01 | 19.87 | +33.4% | 0/40 |

The second example times selection alone with all three nonempty strings,
then separately compares `b` with itself and `c` with `b`.

| Case | #4859 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `select_only` | 7.81 | 8.00 | -1.7% | 21/40 |
| `equal_string` | 13.74 | 59.72 | +334.5% | 0/40 |
| `different_lengths` | 7.42 | 12.80 | +64.4% | 1/40 |

The large slowdown also appears in string equality alone. Selection alone
was close, with Any64 faster in 21 of 40 pairs. The VM's
[string equality](https://github.com/functionalscript/functionalscript/blob/d903e902baf573a27068fb44e132be0229517636/nanvm/lib/src/vm/string/partial_eq.rs)
falls back to [an item comparison](https://github.com/functionalscript/functionalscript/blob/d903e902baf573a27068fb44e132be0229517636/nanvm/lib/src/vm/internal/icontainer.rs#L60-L80)
for these runtime strings. It can reject unequal lengths immediately.
For the same six-unit string the loop checks each code unit.
These are separate optimized loops, so their times need not add up.

## Array indexing

[Source](../members/index_read.rs) · [Samples](index_read.csv)

Each sample times 4,194,304 calls to `view.dot(Index::Element(i))` on
a 1,024-element numeric array. The same deterministic sequence of 16,384
indices repeats 256 times after warmup. Mixed indices range from 0 through
2,047. The benchmark checks the first and last elements, the first miss,
`u32::MAX` and an empty array before timing. Times are ns per read.

| Case | #4859 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `hit` | 6.78 | 14.78 | +116.5% | 0/40 |
| `miss` | 5.72 | 9.06 | +56.2% | 0/40 |
| `mixed` | 12.22 | 18.57 | +52.9% | 1/40 |

These reads include dispatch, bounds checking and returning the borrowed
value or `undefined`. The standalone length loops below scan 65,536
different containers. Subtracting their times from these reads would
mix different memory access patterns.

## Demos and value operations

[Source](../slots/any_layout.rs) · [Samples](samples.csv) · [Demo memory](rss.csv)

Times are ns per element or call unless marked ms. Copying the vector
moves 8 MiB with Any64 and 16 MiB with Any128. The `slot_read` loop
visits the same six borrowed slots and converts each to a boolean.

| Case | #4859 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| Sort 100,000 integers, ms | 453.56 | 461.59 | +3.4% | 13/40 |
| Collatz below 30,000, ms | 342.92 | 407.80 | +19.6% | 1/40 |
| `clone_numbers` | 5.32 | 3.04 | -44.1% | 38/40 |
| `sum_any` | 7.00 | 6.96 | -0.3% | 21/40 |
| `sum_views` | 7.80 | 7.19 | -7.5% | 29/40 |
| `copy_views` | 2.02 | 0.88 | -57.5% | 40/40 |
| `view_numbers` | 3.86 | 3.78 | -2.1% | 22/40 |
| `slot_read` | 3.94 | 5.04 | +29.6% | 3/40 |
| `mixed_bool` | 3.83 | 4.46 | +19.7% | 6/40 |
| `clone_mixed` | 6.61 | 5.28 | -20.7% | 34/40 |
| `array_length` | 0.47 | 3.07 | +586.5% | 0/40 |
| `string_length` | 0.48 | 2.82 | +502.1% | 0/40 |
| `call_captured` | 5.79 | 5.47 | -6.6% | 26/40 |
| `select_sibling` | 5.56 | 7.81 | +33.5% | 2/40 |
| `select_call` | 11.08 | 12.49 | +12.6% | 9/40 |

| Memory | #4859 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Demo peak RSS, KiB | 13,092 | 6,072 | -53.6% | 4/4 |

Four additional pairs ran the demos alone with `DEMOS_ONLY=1`. The driver
sampled Linux `VmHWM` every 10 ms. Both demo outputs passed their checks.

## Slot operations

[Source](../slots/slot_cost.rs) · [Samples](slot_cost.csv)

Times are ns per slot. The first two loops visit values and classify
types respectively. The remaining loops convert each slot to a boolean.

| Case | #4859 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `visit` | 1.14 | 1.09 | -4.3% | 27/40 |
| `classify` | 1.71 | 4.02 | +133.6% | 0/40 |
| `mixed` | 3.96 | 4.48 | +13.1% | 4/40 |
| `scalar` | 4.01 | 3.93 | -2.3% | 26/40 |
| `number` | 4.22 | 3.77 | -10.9% | 37/40 |
| `boolean` | 3.55 | 3.69 | +3.6% | 12/40 |
| `undefined` | 3.57 | 3.73 | +5.4% | 9/40 |
| `string` | 3.50 | 4.55 | +28.8% | 0/40 |
| `array` | 3.59 | 3.68 | +2.4% | 16/40 |
| `bigint` | 3.56 | 7.17 | +104.5% | 0/40 |

## Reproduction

Follow the [#4810 procedure](../slots/README.md#reproduction) with
`d903e902baf573a27068fb44e132be0229517636` in both worktrees.
Use `5830cae4` for the examples. Use the same two demo examples. For indexing, copy `../members/index_read.rs`
to `nanvm/lib/examples/` in both trees and run
`cargo build --offline --release -p nanvm-lib --example index_read`.
Copy `logical_select.rs` and `logical_control.rs` to the same examples directory
and build them with the same command using their example names.
Run each release example on CPU 4 in 40 alternating pairs. This run
used an Intel Xeon Platinum 8573C, Linux x86-64, Rust 1.100.1 and
Node 26.10.0. Node generated the compiler on other CPUs during the
example measurements. All compiler timings came after the builds finished.
