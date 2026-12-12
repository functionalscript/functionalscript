## One loader for an emitted module

**Priority:** P3
**Status:** open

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

### L1a: shared layout codec

Use [layout-pure-uleb](../../../wasm/todo/layout-pure-uleb.md) as the
canonical L1a implementation task; do not open a competing codec PR.
Inspect the existing unsigned LEB helpers in media/wasm/binary/parse and
write before adding any new implementation. Share the section name and
field order in pure FunctionalScript; keep customSections in .mjs.
Preserve absent-section zero defaults. Decide malformed/truncated,
overflow, duplicate section and trailing-field behavior explicitly;
do not silently change compatibility. Test zero, 127/128, multi-byte,
nonzero scratch and entries, and malformed cases under the chosen rule.
Compare emitted bytes before/after. Run compiler and scoped coverage.

### L1b: consolidate ordinary host instantiation

Use a host factory adapter taking (values, layout), so each host can
preserve its own emit policy and argument ordering. Proposed interface,
not a new public contract: load(factory)(compiled, values) returns
{ exports, host }. Read layout, create host, select native rows,
instantiate, call optional init, then keep at the same point as before.
Preserve h.native and the existing nativeHost fallback arguments at
each caller (including made versus own where applicable).

Migrate wasm/testlib.mjs run, doc/sasha-gil/ir/benchmark.run.mjs onHost,
count/proof.mjs load and lifetime/proof.mjs leftAfter one at a time.
Check the actual current call sites before editing. Do not force the
instrumented benchmark/proof.mjs into a loader that hides phase boundaries:
it creates a host with no initial values, initializes, admits objects,
then keeps. Preserve this order. A lower-level instantiation helper may
be shared if it avoids policy flags. Do not route independent WASM proofs
through a Counting host.

Acceptance: unchanged twins, init, literals, indirect calls, bigint
scratch, leak checks, trap behavior and benchmark results. Test two
instances of one compiled module with independent state. No budget
reduction is claimed by this refactor.

### L2: target resources without Rust

See [programming steps](../../../../../doc/sasha-gil/ir/no-rust-programming.md).
Keep resource allocation distinct from value representation and recovery.
The counting host currently chooses data_base=0x100, table_base=0,
memory pages ceil((data_base+data+scratch)/65536), and scratch at
data_base+data. Preserve alignment and non-overlap with heap reservation.
Verify memory growth, static UTF-16, table entries, trap text and
initialization on a JS-only host. Inventory reserve/trap services in
their actual adapters before choosing a contract. No general target API
or IR core redesign in this slice.

### Tasks

- [ ] L1a: share the layout codec.
- [ ] L1b: consolidate ordinary loading.
- [ ] L2: provide JS-only target resources.

Roadmap L3 is heap-only brackets, tracked with step 7 in the programming
plan, not another loader implementation slice.

### Related

- [No Rust](../../../todo/no-rust.md)
- [L0 design](../../../../../doc/sasha-gil/wasm/l0-design.md)
- [The slices](../../../todo/slices.md): slice 12d makes the loader the table maker.
- [Counting state](../count/todo/counting-state-in-fjs.md)
