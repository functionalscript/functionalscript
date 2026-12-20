# Does borrowing more operands favor Any64?

**The smaller view helped copying and borrowed addition. The native
compiler still ran faster with Any128 in all eight comparisons on
[#4805](https://github.com/functionalscript/functionalscript/pull/4805).**
We found no consistent extra compiler speedup for Any64 from the changes
on that branch.

## Compile the path module to Rust

| Native compiler | Any128 median | Any64 median | Median paired change |
|---|---:|---:|---:|
| [Earlier](https://github.com/functionalscript/functionalscript/commit/9db3ebea73b344f621dc08e4d0257f1c22959eb1) elapsed | 13.10 s | 16.51 s | +28.9% |
| [#4805 at 7e7d2fe](https://github.com/functionalscript/functionalscript/commit/7e7d2fed2aa3cb7fb4c2d78b83fe008ae202aac5) elapsed | 12.76 s | 15.68 s | +20.3% |
| Earlier peak RSS | 18,090 KiB | 16,574 KiB | −8.4% |
| #4805 peak RSS | 18,122 KiB | 16,696 KiB | −8.2% |

Each block measured all four executables. The last column takes the
median of the eight Any64/Any128 ratios within a revision, minus one.
That differs from dividing the two column medians.

To check which layout benefited more, compare the revisions **within
each block**. Median elapsed time fell 8.7% for Any128 and 8.5% for
Any64 by this paired measure. Dividing the new Any64/Any128 time ratio
by the old ratio in each block gave a median of 0.961. The ratio fell
in four blocks and rose in four, with a range of 0.71 to 1.23. Treat
the apparent narrowing of the median gap as inconclusive.

All 16 outputs per revision were byte-identical across layouts, 106,486
bytes for the earlier compiler and 106,518 bytes for #4805. Both matched
their respective Node references after renumbering generated identifiers.
Different revisions emit different Rust.

## Direct measurements on #4805

`VAny` is an alias for `ViewAny`. The 128-bit VM stores a 16-byte `Any` and
a 16-byte `VAny`. The patched VM stores 8 bytes for each. Both
`Option<Any>` and `Option<VAny>` stayed at 16 bytes in both builds.
Neither build embeds strings or bigints.

The [Rust benchmark](any_layout.rs) uses 1,048,576 numeric values.
The owned fold computes `a + b.clone()` and the borrowed fold computes
`a.view() + b.view()`. Both return an owned accumulator and check the
same exact sum. The copy test clones a prebuilt vector of views. The
number read converts each view to a number and accumulates in `f64`.

| Median time | Any128 | Any64 | Paired time change | Any64 wins |
|---|---:|---:|---:|---:|
| Copy views, ns per element | 1.89 | 0.88 | −56.6% | 10/10 |
| Add borrowed numbers, ns per element | 6.95 | 5.60 | −20.2% | 10/10 |
| Add owned numbers, ns per element | 5.05 | 5.18 | +8.1% | 3/10 |
| Read numbers through views, ns per element | 3.66 | 3.50 | −4.6% | 6/10 |
| Sort 100,000 integers, ms | 299.61 | 329.45 | +12.8% | 2/10 |
| Collatz below 30,000, ms | 274.43 | 313.93 | +13.9% | 2/10 |

The smaller views help the borrowed fold relative to Any128. Within
Any64 the borrowed fold still took 5.4% longer than the owned fold
by median paired time. Within Any128 the corresponding gap was 30.5%.
Numbers carry no reference count, so this measures representation and
operator costs without saving a retain or release on the numeric inputs.

[Ten pairs](samples.csv) alternated order on CPU 4 while Node generated
the compiler on other cores. The demo outputs matched their expected
text on every run. Across [four separate memory pairs](rss.csv) median
peak RSS for the two demos in one process fell from 12,898 to 6,070 KiB.
Length scans and selecting group members still took longer with Any64.
The two builds passed their release tests and doctests (694 for Any128,
695 for Any64), Clippy on the VM and example, and workspace formatting.

## Compiler method

The [raw compiler timings](path.csv) cover eight blocks of four runs.
Each block ran the earlier 128-bit and 64-bit executables and their #4805
counterparts once each. Each executable occupied each position twice. All
runs were serial on logical CPU 4 of the same shared Intel Xeon Platinum
8573C host. No builds or self-compilations ran alongside them. The earlier
executables are the binaries used for the [original experiment](../README.md).
Use the new interleaved runs for comparisons between revisions, since the
absolute times changed between sessions.

Each process ran `fjsrs c fjs/path/module.f.js output.rs` from the
same #4805 tree, with a fresh output path. Wall time includes startup
and I/O from fork to exit. Linux `wait4` supplied peak RSS and CPU time.
The Node bootstrap, Rust builds and output checks are outside the timer.
This is a real native compiler workload. It does not measure a full
self-compile, which exhausted the stack in both earlier builds.

Both layouts at a given revision share identical compiler Rust input.
The #4805 translation was 8,242,475 bytes (SHA-256
`1c2806acf3c2ec4d9cfdbc883fd02544502bc253c283d251f706d69a6aef4a42`).
The generated compiler changes across revisions because #4805 alters the
Rust emitter. Its stack includes #4796, borrowed reads, arithmetic fast
paths and other VM changes. This experiment compares how much those
changes help each layout together. It cannot attribute a compiler timing
change to view width alone.

## Reproduce

Use the [original build procedure](../README.md#reproduce) twice with
separate temporary roots. First use the original revision and example,
then use commit `7e7d2fed2aa3cb7fb4c2d78b83fe008ae202aac5` from #4805
and [this example](any_layout.rs). The same [Any64 patch](../any64.patch)
applies to both revisions. Bootstrap each compiler once from its own
checkout, then use that file in both builds. Use Rust 1.100.1 and Node
26.10.0 on x86-64 Linux.

For the four compiler binaries, use the block and order columns in
[path.csv](path.csv) and the #4805 baseline checkout as the common working
directory. Use a new output name per process. Compare the bytes within
each revision before comparing against the Node compiler at that revision.
The [identifier check](../compare_compiler.py) explains the normalization.
For the examples run ten pairs in alternating order on CPU 4. The demo
memory check uses `DEMOS_ONLY=1` as in the original experiment.
