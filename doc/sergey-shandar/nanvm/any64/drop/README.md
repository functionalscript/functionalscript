# Any64 on #4872

Both compilers use [#4872 at c019b8eb](https://github.com/functionalscript/functionalscript/commit/c019b8eb3bb50e7c059953743d3e4d10c247d6be).
The rebased #4872 head `97c10ba3` has the same Git tree as `c019b8eb`.
The #4799 build adds the [opt-in Any64 patch](../any64.patch). Both
layouts use the same block storage types and #4872's drop paths.
Any64 stores length in the block and points at a function's member entry.
The patched VM passed all 658 release tests and doctests, Clippy and formatting.

Node generated the compiler once with
`node fjs/fjs.mjs c fjs/stable.f.js program.rs`. Both release builds of
`nanvm/fjsrs` used these same 8,528,753 bytes as `src/gen.program.rs`
(SHA-256 `0641a4674485e9571e19665c53b30e1462daf6f4161ba64a2bec93ff3a24e1db`).
Timings include compiler startup and file I/O. Generating Rust with Node
and building the executables are outside the timed intervals.

## Full compiler self-compilation

| `fjsrs c fjs/stable.f.js stage2.rs` | #4872 Any128 | #4799 Any64 | Change |
|---|---:|---:|---:|
| Elapsed | 1h 51m 30s | 2h 28m 16s | +33.0% |
| Peak RSS, KiB | 284,792 | 250,744 | −12.0% |

[One run per layout](self.csv), launched together on separate logical CPUs
(2 and 4) with a 1 GiB stack limit. This single comparison estimates the
difference. The repeated module runs below check whether it holds on a
smaller input.

Both native outputs were byte-identical (8,528,595 bytes, SHA-256
`7fcd9183bfa6cd1a1930d205f68a8274d0392acf6064cc246d0132e7bfdba59e`).
The Node output was 158 bytes longer. All three matched after
[renumbering generated identifiers](../captures/compare_self.py).
I built each native output as the next release compiler and used each
executable to compile the path module. Both reproduced the first native
compiler's output byte for byte. See the [build and comparison steps](../captures/README.md#full-compiler-self-compilation-on-1a9de2b5)
using the #4872 revision above.

## Compiling the path module

| `fjsrs c fjs/path/module.f.js path.rs` | #4872 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Elapsed time, s | 15.00 | 20.19 | +34.3% | 0/10 |
| Peak RSS, KiB | 18,148 | 16,712 | −7.8% | 10/10 |

[Ten pairs](path-serial.csv) ran serially on logical CPU 4 with alternating
order. Each layout column shows the median. The paired change is the median
of ten Any64/Any128 ratios minus one. Linux `wait4` supplied peak RSS.
Any64 took 24.6% to 42.3% longer across pairs. All 20 native runs emitted
identical Rust (106,469 bytes), matching Node after [generated identifier
renumbering](../compare_compiler.py).

The [previous comparison](../captures/) used a different compiler revision.
Changes between those runs cannot be attributed to the drop implementation alone.

## Example timings

Each case below uses 40 alternating pairs. The last column counts pairs
where Any64 finished faster. Changes use the median of paired ratios,
which can differ from the ratio of the two displayed medians.

## Borrowed logical expressions

[Expression source](../logical/logical_select.rs) · [Samples](logical_select.csv) ·
[Control source](../logical/logical_control.rs) · [Control samples](logical_control.csv)

The first example uses #4859's borrowed expression
`((a && b) || c) === b`. The inputs are prebuilt VM strings. With
`a = "left"`, `b = "middle"` and `c = "fallback"`, it selects `b` and
compares it with itself. Setting either `a` or `b` to the empty string
selects `c` and compares strings of different lengths. Each example checks
the result and warms up for one million iterations before timing another
million. Times are ns per evaluation.

| Case | #4872 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `select_b` | 31.97 | 119.43 | +270.4% | 0/40 |
| `falsy_a` | 22.97 | 35.45 | +59.3% | 2/40 |
| `falsy_b` | 22.88 | 31.95 | +35.1% | 2/40 |

The second example times selection alone with all three nonempty strings,
then separately compares `b` with itself and `c` with `b`.

| Case | #4872 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `select_only` | 12.70 | 14.34 | +7.9% | 13/40 |
| `equal_string` | 19.30 | 96.05 | +399.9% | 0/40 |
| `different_lengths` | 8.90 | 20.31 | +134.2% | 2/40 |

## Array indexing

[Source](../members/index_read.rs) · [Samples](index_read.csv)

Each sample times 4,194,304 calls to `view.dot(Index::Element(i))` on
a 1,024-element numeric array. The same deterministic sequence of 16,384
indices repeats 256 times after warmup. Mixed indices range from 0 through
2,047. The benchmark checks the first and last elements, the first miss,
`u32::MAX` and an empty array before timing. Times are ns per read.

| Case | #4872 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `hit` | 6.88 | 15.13 | +122.1% | 0/40 |
| `miss` | 5.50 | 8.61 | +50.9% | 1/40 |
| `mixed` | 12.85 | 18.63 | +48.6% | 1/40 |

These reads include dispatch, bounds checking and returning the borrowed
value or `undefined`. The standalone length loops below scan 65,536
different containers. Subtracting their times from these reads would
mix different memory access patterns.

## Demos and value operations

[Source](../slots/any_layout.rs) · [Samples](samples.csv) · [Demo memory](rss.csv)

Times are ns per element or call unless marked ms. Copying the vector
moves 8 MiB with Any64 and 16 MiB with Any128. The `slot_read` loop
visits the same six borrowed slots and converts each to a boolean.

| Case | #4872 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| Sort 100,000 integers, ms | 444.13 | 487.62 | +11.8% | 10/40 |
| Collatz below 30,000, ms | 390.22 | 392.42 | +5.3% | 12/40 |
| `clone_numbers` | 7.55 | 3.39 | -57.0% | 40/40 |
| `sum_any` | 7.35 | 7.72 | -2.5% | 21/40 |
| `sum_views` | 8.75 | 7.79 | -14.4% | 25/40 |
| `copy_views` | 2.96 | 1.24 | -59.8% | 40/40 |
| `view_numbers` | 5.74 | 4.76 | -18.0% | 31/40 |
| `slot_read` | 5.42 | 6.03 | +12.1% | 12/40 |
| `mixed_bool` | 5.15 | 5.86 | +11.0% | 14/40 |
| `clone_mixed` | 8.35 | 4.97 | -42.8% | 39/40 |
| `array_length` | 0.51 | 4.14 | +707.5% | 0/40 |
| `string_length` | 0.46 | 3.52 | +625.4% | 0/40 |
| `call_captured` | 7.08 | 11.98 | +72.6% | 1/40 |
| `select_sibling` | 3.94 | 5.90 | +44.8% | 6/40 |
| `select_call` | 10.43 | 18.18 | +79.4% | 1/40 |

| Memory | #4872 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Demo peak RSS, KiB | 13,076 | 6,140 | -53.1% | 4/4 |

Four additional pairs ran the demos alone with `DEMOS_ONLY=1`. The driver
sampled Linux `VmHWM` every 10 ms. Both demo outputs passed their checks.

## Slot operations

[Source](../slots/slot_cost.rs) · [Samples](slot_cost.csv)

Times are ns per slot. The first two loops visit values and classify
types respectively. The remaining loops convert each slot to a boolean.

| Case | #4872 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `visit` | 1.60 | 1.92 | +25.9% | 7/40 |
| `classify` | 1.27 | 6.01 | +364.7% | 0/40 |
| `mixed` | 5.55 | 5.97 | +6.8% | 13/40 |
| `scalar` | 5.37 | 4.77 | -15.6% | 33/40 |
| `number` | 5.20 | 4.45 | -18.5% | 35/40 |
| `boolean` | 4.72 | 4.58 | -3.3% | 22/40 |
| `undefined` | 4.62 | 4.50 | -1.6% | 21/40 |
| `string` | 4.90 | 5.22 | +7.4% | 12/40 |
| `array` | 4.62 | 4.53 | -2.6% | 23/40 |
| `bigint` | 4.76 | 8.20 | +70.2% | 1/40 |

## Reproduction

Follow the [#4810 procedure](../slots/README.md#reproduction) with
`c019b8eb3bb50e7c059953743d3e4d10c247d6be` in both worktrees.
Use the same two demo examples. For indexing, copy `../members/index_read.rs`
to `nanvm/lib/examples/` in both trees and run
`cargo build --offline --release -p nanvm-lib --example index_read`.
Copy `../logical/logical_select.rs` and `../logical/logical_control.rs` to the same examples directory
and build them with the same command using their example names.
Run each release example on CPU 4 in 40 alternating pairs. This run
used an Intel Xeon Platinum 8573C, Linux x86-64, Rust 1.100.1 and
Node 26.10.0. Node generated the compiler on other CPUs during the
example measurements. All compiler timings came after the builds finished.
