## `String::units` is private and re-spelled

**Priority:** P5
**Status:** open

### Problem

`units(from, to)` in [`vm/string/building.rs`](../src/vm/string/building.rs),
the string of a range of code units, is private to that file. `split` in
[`vm/string/patterns.rs`](../src/vm/string/patterns.rs) writes it again as
`piece`. `substring` in the retired L0 module also wrote it a third time.

### Proposal

`units` as a `pub(crate)` method over a `Range<u32>` beside `unit_at` in
`vm/string/code_unit.rs`, used by `slice`, `substring`, `trim` and `split`.
It is the one method a
slice-sharing VM would later hook.

### Tasks

- [ ] `units` shared; the copies over it.
- [ ] `cargo test`, `cargo clippy -- -D warnings`, `cargo fmt -- --check`.

### Related

- [string-slices](./string-slices.md) — `IContainer::slice`, which this
  is the `String`-level step toward; it lists the same callers.
