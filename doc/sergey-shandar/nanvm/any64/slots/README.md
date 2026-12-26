# #4799 versus #4810 in the native compiler

**#4810 finished faster in every pair. #4799 used less memory in every pair.**
Both builds use [#4810 at 8a9b784](https://github.com/functionalscript/functionalscript/commit/8a9b78416745384260281cfa788485f5d144b854),
including borrowed argument slots, captures and native runtime inputs.
The #4799 column applies the [Any64 prototype](../any64.patch) to that
same source. Building #4799 without applying the patch leaves Any128 in use.

| Compile `fjs/path/module.f.js` to Rust | #4810 Any128 | #4799 Any64 | Median paired change |
|---|---:|---:|---:|
| Elapsed time | 11.63 s | 15.40 s | +35.5% |
| Peak process RSS | 18,500 KiB | 16,868 KiB | −9.0% |
| Size of `Any` and `VAny` each | 16 B | 8 B | −50% |
| Size of `Option<VAny>` | 16 B | 16 B | 0% |

The two time columns show medians across ten runs per build. The change
column takes the median of the ten ratios of #4799 to #4810, minus one.
Elapsed time increased by 12.2% to 44.2% across pairs. Dividing the two
time medians instead gives a 32.3% increase.

[All 20 runs](path-serial.csv) launched a fresh native compiler process,
one at a time on logical CPU 4. The builds alternated first position in
successive pairs. The timer includes startup, reading the input and writing
the output. It excludes bootstrap, Cargo and output verification. Linux
`wait4` supplied peak RSS and CPU time. This measures compiling the path
module, not full self-compilation.

Both compilers used the same 8,345,776-byte Rust translation of
`fjs/stable.f.js` (SHA-256
`797599284dc9cf90b01e7e931cf48901657adade2104fbca8b7808cc42e42c9c`).
All 20 native outputs were byte-identical at 107,400 bytes. Node produced
different generated identifier numbers. The [identifier check](../compare_compiler.py)
matched the files after consistent renumbering. The CSV reports the raw
Node comparison.

## Borrowed slots and demos

Both builds include #4810's borrowed `Values::iter`. The
[example](any_layout.rs) visits a six-slot argument list two million times
per sample. It reads a number, a boolean, undefined, a string, an array and
a bigint, converts each to boolean and checks that four are truthy. This
measures iteration **and** conversion. It does not isolate copying a slot.
The copy test clones a prebuilt vector of 1,048,576 numeric views. The
addition test folds the same number of inputs with `a.view() + b.view()`.

| Workload | #4810 | #4799 | Paired time change | #4799 faster |
|---|---:|---:|---:|---:|
| Copy a vector of views, ns per element | 1.96 | 0.82 | −59.6% | 10/10 |
| Iterate slots and convert to boolean, ns per slot | 3.98 | 4.44 | +14.8% | 0/10 |
| Add borrowed numbers, ns per element | 4.84 | 5.34 | +4.4% | 3/10 |
| Call a captured function, ns | 5.26 | 4.28 | −22.2% | 8/10 |
| Select a sibling, ns | 4.00 | 4.67 | +18.0% | 1/10 |
| Sort 100,000 integers, ms | 306.42 | 327.43 | +8.2% | 2/10 |
| Collatz below 30,000, ms | 284.89 | 282.81 | +0.6% | 5/10 |

The [ten demo and microbenchmark pairs](samples.csv) ran on CPU 4 with
alternating order. Node was bootstrapping the compiler on other cores.
Each process warmed up once per workload and checked the demo outputs.
Across [four separate pairs](rss.csv), the combined demo process peak
fell from a median of 13,052 KiB to 6,068 KiB (−53.5%). The memory
benefit depends on the workload. The prototype halves each value slot,
but adds eight bytes to every counted block header.

## What the two loops measure

The [copy and slot loops](any_layout.rs#L62-L80) use different data and
operations. Cloning the vector allocates, copies 8 MiB instead of 16 MiB,
then frees the copy. The slot loop reads 48 or 96 bytes of slots over and
over. Both sets fit in L1 cache. It does no bulk copy.

[Values::iter](https://github.com/functionalscript/functionalscript/blob/8a9b78416745384260281cfa788485f5d144b854/nanvm/lib/src/vm/function/values.rs)
returns views in both builds. [ToBoolean](https://github.com/functionalscript/functionalscript/blob/8a9b78416745384260281cfa788485f5d144b854/nanvm/lib/src/vm/boolean_coercion.rs)
checks the type, then the payload for some types. A number is true when
nonzero and not NaN. An array is always true. A string needs its length
and a bigint needs a zero check. Any128 has an explicit type byte and
inline length. The [patch](../any64.patch) decodes a NaN tag and reads
the length of dynamic strings and bigints from their allocation headers.

A [separate example](slot_cost.rs) repeats the same six-slot loop with
different values. Here are the [ten paired runs](slot_cost.csv) in ns per slot.

| Truthiness input | #4810 | #4799 | Paired time change |
|---|---:|---:|---:|
| Six copies of the number 42 | 3.72 | 2.90 | −20.2% |
| Six copies of the string | 3.76 | 4.30 | +25.6% |
| Six copies of the bigint | 4.01 | 5.11 | +26.7% |
| Numbers, booleans and undefined | 4.29 | 3.62 | −15.7% |
| Original mixed list | 4.00 | 5.02 | +29.3% |

The two executables agree on the direction of the mixed result in all
20 pairs, with different magnitudes (+14.8% and +29.3%). The separate
`classify` test counts four types via `unpack_ref()` without checking the
payload. It took 1.15 versus 4.86 ns per slot. That shows a slowdown can
occur even without length reads. These independently optimized loops
cannot be subtracted to assign an exact cost to a tag or a length read.

## Reproduction

Use the [original procedure](../README.md#reproduce) with revision
`8a9b78416745384260281cfa788485f5d144b854` for both trees and
[this example](any_layout.rs) in both. Only the second tree gets
[the patch](../any64.patch). The example explicitly keeps the returned
capture because #4810 lends the frame slot to its caller.

Use Rust 1.100.1 and Node 26.10.0 on x86-64 Linux. This run used
an Intel Xeon Platinum 8573C. Build the compiler as a standalone copy of
the repository's `nanvm/fjsrs` launcher with the dependency paths pointing
to each tree. Generate `gen.program.rs` once from the unpatched checkout.
Compile each release executable with the same file. Run the compilers
from the unpatched checkout using the order recorded in
[path-serial.csv](path-serial.csv). Give each run a fresh output path.
Use `compiler/path-serial-<pair>-<bits>.rs` and the Node reference
`compiler/path.rs` for the [comparison script](../compare_compiler.py).
Place the CSV in `compiler/` and pass `path-serial` as the argument.

The two builds passed 697 and 698 release tests and doctests respectively
across the VM and demos. Clippy for the VM and example, formatting and
patch application checks passed.

For the additional slot cases, put `slot_cost.rs` next to `any_layout.rs`
and build with `cargo build --release -p nanvm-demos --example slot_cost`.
Run the two examples in alternating pairs as above.
