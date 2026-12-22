# A 64-bit Any in the native FunctionalScript compiler

See the [#4799 versus #4872 comparison](drop/README.md) for the native compiler,
array indexing, borrowed slots and demos with the updated drop paths.

See the [#4799 versus #4863 comparison](captures/README.md) for compiler timings,
closure calls, array indexing, borrowed slots and demos.

See the [#4799 versus #4859 comparison](logical/README.md) for the native compiler,
borrowed logical expressions, string equality, array indexing and demos.

See the [#4799 versus #4856 comparison](loops/README.md) for the native compiler,
array indexing, borrowed slots and demos with borrowed loop snapshots.

See the [#4799 versus #4850 comparison](moves/README.md) for the native compiler,
array indexing, borrowed slots and demos with last-use moves.

See the [#4799 versus #4843 comparison](immutable/README.md) for the native compiler,
array indexing, borrowed slots and demos with immutable local borrows.

See the [#4799 versus #4815 comparison](members/README.md) for the native compiler,
array indexing, borrowed slots and demos with borrowed member arguments.

See the [direct #4799 versus #4810 comparison](slots/README.md) for
the native compiler results and the borrowed slot benchmark code.

See the [borrowed-operand measurements on #4805](borrowed/README.md)
for the comparison across compiler revisions and the direct `VAny` tests.
The measurements below are the original 128-bit and 64-bit comparison.

The [prototype](any64.patch) applies to [9db3ebe](https://github.com/functionalscript/functionalscript/commit/9db3ebea73b344f621dc08e4d0257f1c22959eb1).
Both builds use that revision. The patch stays separate from the default VM
because it assumes low addresses and only targets x86-64 Linux. Neither
strings nor bigints are embedded.

## Native compiler

The stable CLI compiled to 8,226,679 bytes of Rust under Node 26.10.0.
Both release executables use that same Rust source, the repository’s
`nanvm/fjsrs` launcher and the same native effects implementation.
Only the VM changes. The executable sizes were 16,996,552 bytes with
128-bit values and 16,686,984 bytes with 64-bit values.

The timer starts before launching a fresh process and stops when the process
exits. It includes loading the compiler, filesystem I/O and generating Rust.
It excludes the initial Node bootstrap, building the executables with Cargo
and checking the output. Linux `wait4` reports peak process RSS in KiB.

### Compile fjs/path/module.f.js to Rust

| Median of six runs per build | 128-bit | 64-bit | Median paired change |
|---|---:|---:|---:|
| Elapsed time | 21.07 s | 25.91 s | +22.9% |
| Peak RSS | 17,856 KiB | 16,518 KiB | −7.5% |

[All six pairs](path-serial.csv) ran one process at a time on logical CPU 4,
alternating which build ran first. The self-compiles ran on other cores.
The 64-bit compiler took longer in all six pairs. The earlier
[two concurrent pairs](path.csv) had large differences between CPUs 3 and 4.
Swapping CPUs reversed the winner. They are excluded from the table.

All 16 native outputs were byte-identical at 106,486 bytes. The Node output
had different generated identifier numbers. [Renumbering each identifier
family in order of first occurrence](compare_compiler.py) while preserving
quoted strings made the files identical. The CSV field `matches_node`
reports the raw comparison.

### Compile fjs/stable.f.js to Rust

Both original native compilers overflowed the default 8 MiB process
stack compiling their own source. Neither wrote a Rust file. There is no
completed self-compilation timing. The path module is a separate workload.

## Representation

* The word is a raw pointer to preserve Rust pointer provenance. Tagging uses wrapping addition, including for static relocations. Numbers use their IEEE bits with a canonical positive quiet NaN. Tags 1 through 7 encode boolean, nullish, array, string, bigint, function and object. The nullish payload distinguishes undefined from null.
* A negative quiet NaN marks a counted value. A clone retains once and a drop releases once. The counted header grows from 8 to 16 bytes to hold length and string form or bigint sign. Arrays and objects store 8-byte slots, so an N-element heap array takes 16 + 8N bytes instead of 8 + 16N before allocator rounding. `Option<Any>` remains 16 bytes.
* Static arrays and objects reuse the existing identity word for length. Strings and bigints remain out of line, including literals. A one-unit string still points into the shared table. Its pointer uses a low bit to distinguish it from a literal descriptor.
* A dynamic function points directly to its member entry. The entry has a pointer back to the shared frame. Getting a sibling follows that pointer, reads the capture count and selects the entry. There is no index in the value and no separate allocation per member.

This is a native experiment only. It assumes all addresses fit in 48 bits and the ELF loader supports tag addends. Heap allocations are checked. Static addresses are assumed to fit, including addresses passed to static constructors. A high static address can corrupt the tag and make the value unsafe. Do not ship this without enforcing that invariant or choosing a fallback. The patch does not support WebAssembly, other platforms or arbitrary address layouts.

## Measurement

Rust 1.100.1, default Cargo release profile, Linux x86-64, Intel Xeon Platinum 8573C, shared cloud host, CPU 2. Each batch has ten pairs of separate processes, alternating order. Each workload warms up once per process. The two compiled demos load their modules before timing, run through the native effects host and check exact output. Sort processes 100,000 integers. Collatz searches starting values below 30,000.

Cloning includes allocating a new vector and dropping it. The numeric and mixed vectors have 1,048,576 elements. The mixed vector repeats a six-value pattern with shared heap objects. The length scans read 65,536 distinct small arrays or strings in allocation order, repeated 256 times. This favors vectorization of the 128-bit inline lengths. It does not estimate the penalty for reading one hot length. The function tests repeatedly access the same two-member group. These are workload comparisons, not isolated instruction costs.

The RSS check uses a separate process for each build and pair. It samples Linux VmHWM every 10 ms while running just the two demos, including their warmups. This is a combined process peak including code, runtime and allocator, not a heap allocation count.

## Demos and microbenchmarks

The first batch ran in the development trees. The second used a clean fetch and applied the saved patch. Both used the same Rust benchmark. Early pairs overlapped with other build or validation work on this shared host. The last column checks the result after excluding the first four pairs of **each** batch. No samples are removed from the main result.

Times are medians per build. The paired change is the median of each pair’s 64-bit time divided by its 128-bit time, minus one. Negative means less time. This can differ from dividing the two column medians. Wins count the pairs in which the 64-bit build finished sooner.

| Workload | 128-bit | 64-bit | Paired time change | Wins | Last six pairs per batch |
|---|---:|---:|---:|---:|---:|
| sort | 745.32 ms | 806.50 ms | +13.8% | 6/20 | +13.0% |
| collatz | 525.01 ms | 506.56 ms | -0.8% | 12/20 | -1.0% |
| clone_numbers | 5.69 ns | 2.73 ns | -50.6% | 18/20 | -48.5% |
| sum_any | 39.11 ns | 33.99 ns | -11.5% | 15/20 | -11.5% |
| mixed_bool | 4.56 ns | 5.04 ns | +16.2% | 4/20 | +18.7% |
| clone_mixed | 6.83 ns | 5.04 ns | -27.9% | 17/20 | -27.9% |
| array_length | 0.46 ns | 3.34 ns | +685.2% | 0/20 | +706.8% |
| string_length | 0.46 ns | 2.73 ns | +537.5% | 0/20 | +511.3% |
| call_captured | 6.27 ns | 6.64 ns | +4.9% | 7/20 | -0.8% |
| select_sibling | 4.28 ns | 6.67 ns | +61.7% | 3/20 | +55.9% |
| select_call | 9.99 ns | 12.50 ns | +26.4% | 2/20 | +35.3% |

The main wins are in copying, dropping and summing vectors. The two demo results do not support switching the default for speed. Sort took longer in 14 pairs. Collatz changed direction between batches. A captured call alone was close, while selecting a sibling before each call was slower in 18 pairs. Length scans regressed in every pair. These tests do not attribute sort's regression to any particular operation.

The first optimization to try is keeping a borrowed slice across an array loop so it can reuse the decoded pointer and length. For groups, compare a small index stored in spare alignment bits against the entry pointer approach. Keep both changes separate from embedded strings and bigints so their effects can be measured independently.

The raw timings are in `samples.csv`. Each microbenchmark reports nanoseconds per element or operation. Each demo reports nanoseconds per complete execution. The peak memory observations are in `rss.csv`. The prototype passed 691 release tests and doctests across nanvm-lib and nanvm-demos, plus Clippy for the library and benchmark and the workspace formatting check.

Across four pairs the median combined demo peak fell from 12,362 KiB (12.07 MiB) to 6,604 KiB (6.45 MiB), a 46.6% reduction. This is a comparison of the two process medians. Workloads dominated by many small allocations may see less benefit because the header grows by one word.

## Reproduce

Use Linux x86-64, Node 26.10.0 and Rust 1.100.1. From this directory
prepare two clean checkouts of the measured revision. These commands
replace the small help-only program in the two temporary checkouts.

```bash
experiment=$PWD
root=$(mktemp -d)
cd "$root"
git init -q baseline
git -C baseline fetch --depth=1 https://github.com/functionalscript/functionalscript.git 9db3ebea73b344f621dc08e4d0257f1c22959eb1
git -C baseline checkout --detach FETCH_HEAD
git clone baseline latest
git -C latest apply "$experiment/any64.patch"
mkdir compiler
export RUSTUP_TOOLCHAIN=1.100.1
(cd baseline && node fjs/fjs.mjs c fjs/stable.f.js "$root/compiler/compiler.rs")
for tree in baseline latest
do
    cp compiler/compiler.rs "$tree/nanvm/fjsrs/src/gen.program.rs"
    mkdir -p "$tree/nanvm/demos/examples"
    cp "$experiment/any_layout.rs" "$tree/nanvm/demos/examples/"
    (cd "$tree" && cargo build --release -p nanvm-fjsrs)
    (cd "$tree" && cargo build --release -p nanvm-demos --example any_layout)
done
```

The measurements used a standalone copy of the same launcher with the two
dependency paths pointing at the corresponding checkout, as in the
[repository procedure](../../../sasha-gil/ir/compiler-wasm.md#same-revision-cli-measurements).
To time one pair, use the same working directory for both executables.
For the full compiler, change the source to `fjs/stable.f.js`. Record
the elapsed time and peak RSS for each run. Alternate order on repeats.
The demo example prints nanoseconds per unit and checks both demo outputs.

```bash
cd "$root/baseline"
for tree in baseline latest
do
    /usr/bin/time -v taskset -c 4 "$root/$tree/target/release/fjsrs" c fjs/path/module.f.js "$root/$tree.rs"
done
cmp "$root/baseline.rs" "$root/latest.rs"
taskset -c 2 "$root/baseline/target/release/examples/any_layout"
taskset -c 2 "$root/latest/target/release/examples/any_layout"
```

To check the recorded path runs, place the native outputs in
`compiler/path-serial-<pair>-<bits>.rs` and the Node reference in
`compiler/path.rs`. Copy `path-serial.csv` into `compiler/` and run
`python3 "$experiment/compare_compiler.py" path-serial` from its parent.
