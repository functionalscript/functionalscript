## One loader for an emitted module

**Priority:** P3
**Status:** done — L1a, L1b and L2, in no-Rust 7e

### Problem

Ordinary host instantiation is duplicated in wasm/testlib.mjs run,
doc/sasha-gil/ir/benchmark.run.mjs onHost, count/proof.mjs load and
lifetime/proof.mjs leftAfter. The short forms can omit layout, native
rows or init when a fixture grows new requirements. The layout reader
and writer also duplicate the field order and unsigned LEB encoding.

### Current state (2026-12-09 source audit)

The loader responsibility follows [L0 design §5](../../../../../doc/sasha-gil/wasm/l0-design.md#5-memory-and-table-made-by-the-loader-imported-by-both-modules).
The layout reader has already moved to wasm/layout.mjs; wasm/testlib.mjs
re-exports it. The section has THREE fields: data, scratch, entries.
Scratch is used by Words.read_words and must not be lost in consolidation.
The counting factory takes (values, data, entries, stringEmit, scratch).
Do not pass scratch as its fourth argument.

### L1a: shared layout codec (done)

[The codec](../../../wasm/layout/module.f.js) shares the section name and
field order in FunctionalScript, on the binary format's own unsigned LEB128
writer and reader; [layout.mjs](../../../wasm/layout.mjs) keeps only
`customSections`. An absent section still reads as zeros. A present one
must hold exactly three u32 numbers: a truncated or overlong number, one
past 2^32, a missing field, trailing bytes or a second section is refused.
The emitter always wrote the three fields, so its bytes are unchanged.

### L1b: consolidate ordinary host instantiation (done)

[load.mjs](../load.mjs) takes a host factory of `(values, layout)`, so each
host keeps its own emit policy and argument order:
`load(factory)(compiled, values)` reads the layout, makes the host,
instantiates with its `fjs:l0` imports and its native rows (or the
JavaScript rows over `made ?? own`), binds it, runs `init` where there is
one, and keeps, and answers `{ exports, host }`. `loadCounting` (in the
[test host](../../../host/js/test/module.mjs)) is the
counting host's factory. wasm/testlib.mjs `run`,
doc/sasha-gil/ir/benchmark.run.mjs `onHost` and lifetime/proof.mjs
`leftAfter` load through it; benchmark.run's fallback rows now read
`made ?? own` like the others (its programs import no `fjs:l1-native`
row since no-Rust 7d4). Two loads of one compiled module are apart
(count/proof.mjs `loadTwice`).

Left direct on purpose: `fjs/ir/host/js/proof.mjs` `load` proves the bare JavaScript
host, whose first values are alive and not kept, and benchmark/proof.mjs
records each phase apart. The demo runner (nanvm/demos/ir/host.mjs) binds
the IR heap's bracket into the NaNVM host; it moves with L2.

### L2: target resources without Rust (done)

The [JavaScript host](../../../host/js/module.mjs) is the JavaScript-only target: it
makes the memory (data_base=0x100, pages for data and scratch, scratch at
data_base+data), the table (table_base=0) and the trap text, with no Rust.
Every host proof already runs on it. No-Rust 7e moved the rest onto it:

- [the demo runner](../../../../nanvm/demos/ir/host.mjs) loads a program
  through [load.mjs](../load.mjs) on the counting host with emit B, and the
  page fetches only the program (no `nanvm_l0_wasm.wasm`, no L0 build in
  `gen.build.sh`). Sort and Collatz run as fast as on NaNVM's `.wasm`
  (sort 305 ms against 309 ms, Collatz 29 ms against 27 ms, in Node);
- `loadAdmitting` admits a program's inputs into its IR heap (D9), so a
  program reads them with no import; the benchmark runner passes its
  arguments that way
  ([benchmark.md](../../../../../doc/sasha-gil/ir/benchmark.md#after-admission-at-entry-no-rust-7e)).

No-Rust 7e then removed the NaNVM host, its differential test and the CI
step that built `nanvm-l0-wasm` for it; the demos' run of sort and
Collatz is a host proof (nanvm/demos/ir/proof.mjs).

### Tasks

- [x] L1a: share the layout codec.
- [x] L1b: consolidate ordinary loading.
- [x] L2: provide JS-only target resources.

Roadmap L3 is heap-only brackets, tracked with step 7 in the programming
plan, not another loader implementation slice.

### Related

- [No Rust](../../../../../doc/sasha-gil/ir/no-rust.md)
- [L0 design](../../../../../doc/sasha-gil/wasm/l0-design.md)
- [The slices](../../../todo/slices.md): slice 12d makes the loader the table maker.
- [Counting state](../../../host/js/state/module.f.js)
