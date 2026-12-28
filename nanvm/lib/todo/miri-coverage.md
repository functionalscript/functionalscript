## Widen what Miri checks

**Priority:** P3
**Status:** open

### Problem

CI's `miri` job ([`fjs/ci/miri`](../../../fjs/ci/miri/module.f.js)) runs
`cargo miri test -p nanvm-lib`, and found no undefined behaviour and no leak
when it was added. Four things stay outside it, each left there for a reason
measured then, at `15a0975` with `nightly-2026-12-28`.

**The other crates.** `cargo miri test --workspace` does not pass:

- `nanvm-harness` and `nanvm-demos` run compiled programs for a hundred
  thousand iterations, in most of `nanvm-harness`'s integration tests
  (`tests/deferred_owning_tail_calls.rs` is one). One such test takes Miri
  longer than the whole of `nanvm-lib`. Their `unsafe` is generated: the
  calls of `nanvm_lib::vm::bigint` and `utf16` in `gen.expected`.
- `nanvm-effects-node` reads and writes real files, which Miri refuses in
  isolation (`statx` is the first refusal). `-Zmiri-disable-isolation` lets it
  through; what Miri then supports of the crate is not known. The crate has
  one `unsafe`.
- `nanvm-fjsrs` passes as it is.

**The tests ignored under Miri.** Some twenty tests of `nanvm-lib` are ignored
under Miri. Those of a limit carry
`#[cfg_attr(miri, ignore = "too slow under Miri")]`: the BigInt limits, the
`too_long` refusals and the objects of many keys. Each takes a native run more
than a few milliseconds and Miri minutes. The code they reach is reached by
smaller tests, but the limit itself is not interpreted.

The deep values of `vm::test::deep` are a hundred levels deep under Miri and
not a hundred thousand (`DEPTH`), so the tests of `vm::storage`, which release
them, run. The five that read a deep value keep it unreleased (`deep::leak`),
which Miri reports as a leak, and carry `ignore = "leaks its root"`.

**Rounding.** The job sets `MIRIFLAGS=-Zmiri-no-extra-rounding-error`. Without
it Miri adds an error of its own to the float operations whose precision Rust
leaves to the platform, and eight tests fail on the last digit:
`vm::number::pow`'s `departures_from_powf` (`1023.9999999999998` for `1024`),
`vm::number::format`'s `radix`, `vm::bigint::to_f64`'s `range`,
`vm::number::binary64`'s `agrees_with_u128_as_f64`, `vm::number_coercion`'s
`non_decimal_rounds_once`, `vm::runtime`'s `fround_uses_the_common_runtime`,
`vm::string_coercion`'s `power_of_two_boundary_is_not_a_tie` and the
integration test `generated_operator_cases`. Miri is saying that these answers
are the host's `libm`'s and that Rust promises none of them. Whether each is
`**`, which ECMAScript leaves to the implementation, or a conversion that has
to be exact on every platform and reaches `powf` or `powi` on the way, has not
been looked at. The second kind is a defect.

**Provenance.** `nanenum`'s `Raw64::from_raw64` casts an integer to a pointer,
and Miri warns that it may miss pointer bugs behind such a cast. With
[the provenance API](./nanenum-provenance-api.md) in place the job can add
`-Zmiri-strict-provenance`.

### Tasks

- [ ] Read the eight float tests: which operation each depends on, and
      whether its answer has to be the same on every platform.
- [ ] Run `nanvm-fjsrs` in the job.
- [ ] Decide what of `nanvm-harness` and `nanvm-demos` Miri should run: a
      smaller iteration count under `cfg(miri)`, or the tests without a loop.
- [ ] Try `nanvm-effects-node` with `-Zmiri-disable-isolation`.
- [ ] Smaller sizes under `cfg(miri)` for the ignored tests whose subject is
      memory and not time, as `DEPTH` has.
- [ ] Release the root in the five reads of a deep value, now that a deep
      value is released without recursion, and run them under Miri.
- [ ] `-Zmiri-strict-provenance`, after
      [the provenance API](./nanenum-provenance-api.md).

### Related

- [`fjs/ci/miri`](../../../fjs/ci/miri/module.f.js) — the job.
- [the provenance API](./nanenum-provenance-api.md).
- [deep nesting](./array-deep-nesting.md) — why the deep tests leak.
