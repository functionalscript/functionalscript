# Any64 on #4863

The #4799 build applies [the opt-in Any64 patch](../any64.patch) to the
same revision as the Any128 build in each comparison. Both layouts include
#4863's closure optimizations. The [#4859 results](../logical/) came from
a separate run.

## Native compiler after the #4863 merge

At [3b971491](https://github.com/functionalscript/functionalscript/commit/3b97149128c5e417bc89dcc6e67389776bd3fe8b),
the compiler includes parser and serializer changes since the self-compilation
run. I repeated the smaller compiler test here using the same serial procedure
described below. Node generated 8,475,324 bytes of Rust once for both builds
(SHA-256 `b42a102d7090e0ae720d8512ea080bf3e7a1165e33d9ec7f1e076656e70a076f`).

| Compile `fjs/path/module.f.js` to Rust | #4863 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Elapsed time, s | 11.03 | 14.38 | +31.7% | 0/10 |
| Peak RSS, KiB | 17,608 | 15,946 | −9.3% | 10/10 |

[All 20 native runs](path-merged.csv) emitted identical Rust (106,469 bytes).
The raw Node output differed only in generated identifier numbering.

The remaining tests use [1a9de2b5](https://github.com/functionalscript/functionalscript/commit/1a9de2b57b77a1579d339cde09b9fc7328191113),
the #4863 head when self-compilation started.

## Full compiler self-compilation on `1a9de2b5`

| `fjsrs c fjs/stable.f.js` | #4863 Any128 | #4799 Any64 | Change |
|---|---:|---:|---:|
| Elapsed | 1h 31m 30s | 2h 01m 46s | +33.1% |
| Peak RSS, KiB | 288,492 | 245,904 | −14.8% |

[One run per layout](self.csv), launched together on separate logical CPUs
(2 and 4). Other build jobs ran on separate CPUs during part of the test.
These numbers give an estimate. The repeated module runs below provide
a separate check on the direction of the difference.

1. Generate Rust once with `node fjs/fjs.mjs c fjs/stable.f.js program.rs`.
2. Build two release copies of `nanvm/fjsrs` using that same file as
   `src/gen.program.rs`. Use the corresponding VM in each build.
3. Raise the stack limit with `ulimit -S -s 1048576` in Bash. From the
   repository root, time each binary running `fjsrs c fjs/stable.f.js stage2.rs`
   with separate output paths. Only this step is timed.
4. Compare the files with `cmp`. Both native compilers emitted the same
   8,329,267 bytes, SHA-256 `04381c759ce6b86c80b53d6654f37d6c88361967ff98fb578b52ca5d2e385e90`.
   The Node output was 184 bytes longer. Running
   [compare_self.py](compare_self.py) on all three files confirmed that
   consistently renumbering generated identifiers removes the difference.
5. Build each native output as the next release compiler. Use each new
   executable to compile `fjs/path/module.f.js` and compare with the first
   native compiler's output. Both matched byte for byte.

## Where the compiler spends CPU time

On `1a9de2b5`, I profiled four additional alternating pairs compiling
`fjs/path/module.f.js` on CPU 0. All eight outputs matched the uninstrumented
compiler byte for byte. These release binaries included line information.
GNU libc `profil` sampled instruction addresses in the executable, excluding
shared libraries. I resolved inline frames with `addr2line -i` and counted
each sample once per matching category.

| VM operation | Any128 (2,875 samples) | Any64 (3,935 samples) |
|---|---:|---:|
| Tag or index decoding (`type_`, `is_dyn`, `index`) | 113 (3.93%) | 668 (16.98%) |
| Pointer decoding (`ptr`, `payload`) | 0 (0%) | 403 (10.24%) |
| Retain, release or count | 246 (8.56%) | 360 (9.15%) |
| String equality | 54 (1.88%) | 321 (8.16%) |
| Item access | 97 (3.37%) | 269 (6.84%) |
| Length (`len`, `length`, `block_len`, `string_len`) | 13 (0.45%) | 217 (5.51%) |

Length reads cost more with Any64. The profile also points to tag and pointer
decoding. Inline frames overlap, so a sample in a pointer helper called by
a length read can count toward both. Sampling can attribute stalls to nearby
instructions. These shares cannot establish which change caused most of the
slowdown. A controlled test that changes only length access would help isolate it.

## Native compiler on `1a9de2b5`

| Compile `fjs/path/module.f.js` to Rust | #4863 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Elapsed time, s | 10.43 | 13.48 | +29.8% | 0/10 |
| Peak RSS, KiB | 17,492 | 15,928 | -8.9% | 10/10 |

Any128 compiled the path module faster in all ten pairs. Any64 used
less peak memory in all ten. The time penalty ranged from 18.8% to 59.9%.

Each column gives the median of ten samples. The paired change is the
median of the ten Any64/Any128 ratios minus one. A positive change means
more time or memory. The builds alternate first position in successive
pairs. [Each compiler process](path-serial.csv) ran alone on logical CPU 4.
Timing includes startup, input and output. Linux `wait4` supplied peak RSS.
The benchmark excludes generating and building the compiler itself.

Node generated 8,329,451 bytes of Rust from `fjs/stable.f.js` once
(SHA-256 `ecd03ce1ceaf65b29f7d2368eae1c95b26c490f01ae09ba5f98bc7f11a347195`).
Both builds used that source. The [output check](../compare_compiler.py)
reported the following.

```text
20 identical native outputs, 106469 bytes
matches Node after generated identifier renumbering
```

## Example timings

Each case below uses 40 alternating pairs. The last column counts pairs
where Any64 finished faster. Changes use the median of paired ratios,
which can differ from the ratio of the two displayed medians.

Copying views took 55.5% less time with Any64. In-bounds array reads
took 59.5% more time. Both results held across all 40 pairs. Selecting
a sibling function took 50.1% more time, with Any128 faster in 39 pairs.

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

| Case | #4863 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `select_b` | 19.54 | 69.89 | +258.4% | 0/40 |
| `falsy_a` | 14.81 | 23.17 | +55.7% | 0/40 |
| `falsy_b` | 14.88 | 21.39 | +45.2% | 1/40 |

The second example times selection alone with all three nonempty strings,
then separately compares `b` with itself and `c` with `b`.

| Case | #4863 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `select_only` | 8.13 | 9.69 | +19.3% | 7/40 |
| `equal_string` | 14.71 | 70.87 | +390.5% | 0/40 |
| `different_lengths` | 7.58 | 11.72 | +56.3% | 3/40 |

## Array indexing

[Source](../members/index_read.rs) · [Samples](index_read.csv)

Each sample times 4,194,304 calls to `view.dot(Index::Element(i))` on
a 1,024-element numeric array. The same deterministic sequence of 16,384
indices repeats 256 times after warmup. Mixed indices range from 0 through
2,047. The benchmark checks the first and last elements, the first miss,
`u32::MAX` and an empty array before timing. Times are ns per read.

| Case | #4863 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `hit` | 4.88 | 7.76 | +59.5% | 0/40 |
| `miss` | 4.06 | 6.04 | +45.6% | 1/40 |
| `mixed` | 8.86 | 11.67 | +34.1% | 0/40 |

These reads include dispatch, bounds checking and returning the borrowed
value or `undefined`. The standalone length loops below scan 65,536
different containers. Subtracting their times from these reads would
mix different memory access patterns.

## Demos and value operations

[Source](../slots/any_layout.rs) · [Samples](samples.csv) · [Demo memory](rss.csv)

Times are ns per element or call unless marked ms. Copying the vector
moves 8 MiB with Any64 and 16 MiB with Any128. The `slot_read` loop
visits the same six borrowed slots and converts each to a boolean.

| Case | #4863 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| Sort 100,000 integers, ms | 299.78 | 325.60 | +6.3% | 8/40 |
| Collatz below 30,000, ms | 284.92 | 317.96 | +11.2% | 7/40 |
| `clone_numbers` | 4.52 | 2.15 | -54.0% | 38/40 |
| `sum_any` | 5.53 | 6.15 | +8.9% | 15/40 |
| `sum_views` | 6.90 | 5.20 | -24.6% | 37/40 |
| `copy_views` | 1.97 | 0.87 | -55.5% | 40/40 |
| `view_numbers` | 3.61 | 3.55 | +0.7% | 19/40 |
| `slot_read` | 3.81 | 4.30 | +8.6% | 11/40 |
| `mixed_bool` | 3.76 | 3.93 | +2.6% | 15/40 |
| `clone_mixed` | 5.60 | 4.08 | -31.2% | 37/40 |
| `array_length` | 0.34 | 2.97 | +765.6% | 0/40 |
| `string_length` | 0.34 | 2.24 | +590.9% | 0/40 |
| `call_captured` | 4.43 | 4.94 | +13.3% | 13/40 |
| `select_sibling` | 3.76 | 5.74 | +50.1% | 1/40 |
| `select_call` | 8.24 | 9.79 | +15.8% | 11/40 |

| Memory | #4863 Any128 | #4799 Any64 | Paired change | Any64 lower |
|---|---:|---:|---:|---:|
| Demo peak RSS, KiB | 13,100 | 6,076 | -53.6% | 4/4 |

Four additional pairs ran the demos alone with `DEMOS_ONLY=1`. The driver
sampled Linux `VmHWM` every 10 ms. Both demo outputs passed their checks.

## Slot operations

[Source](../slots/slot_cost.rs) · [Samples](slot_cost.csv)

Times are ns per slot. The first two loops visit values and classify
types respectively. The remaining loops convert each slot to a boolean.

| Case | #4863 Any128 | #4799 Any64 | Paired change | Any64 faster |
|---|---:|---:|---:|---:|
| `visit` | 0.91 | 0.79 | -14.8% | 34/40 |
| `classify` | 1.13 | 4.69 | +307.2% | 0/40 |
| `mixed` | 3.72 | 4.42 | +19.5% | 6/40 |
| `scalar` | 3.65 | 3.53 | -3.7% | 29/40 |
| `number` | 3.36 | 2.54 | -25.4% | 37/40 |
| `boolean` | 3.16 | 3.56 | +18.3% | 6/40 |
| `undefined` | 2.98 | 3.71 | +23.5% | 2/40 |
| `string` | 3.07 | 3.41 | +14.1% | 5/40 |
| `array` | 3.07 | 3.64 | +17.3% | 5/40 |
| `bigint` | 3.06 | 5.65 | +84.6% | 0/40 |

## Reproduction

Follow the [#4810 procedure](../slots/README.md#reproduction) with
`1a9de2b57b77a1579d339cde09b9fc7328191113` in both worktrees.
Use the same two demo examples. For indexing, copy `../members/index_read.rs`
to `nanvm/lib/examples/` in both trees and run
`cargo build --offline --release -p nanvm-lib --example index_read`.
Copy `../logical/logical_select.rs` and `../logical/logical_control.rs` to the same examples directory
and build them with the same command using their example names.
Run each release example on CPU 4 in 40 alternating pairs. This run
used an Intel Xeon Platinum 8573C, Linux x86-64, Rust 1.100.1 and
Node 26.10.0. Node generated the compiler on other CPUs during the
example measurements. All compiler timings came after the builds finished.
