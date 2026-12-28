# Rust (`nanvm/lib/`)

Rules for the Rust crate — NaNVM, the native FunctionalScript VM.
Repository-wide rules live in the root [AGENTS.md](../../AGENTS.md), and the design
principles both code bases follow live in [DESIGN.md](../../doc/DESIGN.md).

## Contents

1. [Commands](#1-commands)
2. [Coding style](#2-coding-style)

---

## 1. Commands

```bash
cargo fetch              # install dependencies
cargo test               # test every crate; -p nanvm-lib for this one alone
cargo clippy -- -D warnings   # lint, as CI does: a warning fails there
cargo fmt -- --check     # verify formatting
```

Run all three checks before submitting any change that touches Rust — a `.rs`,
a Cargo manifest, Rust that `npm run gen` rewrites. A change that touches no
Rust skips them ([AGENTS.md](../../AGENTS.md)).

CI also runs this crate's tests under [Miri](https://github.com/rust-lang/miri),
which reports undefined behaviour and leaks. That is CI's check, a run of
several minutes, and not one a change owes before a push; run it when the
change is to `unsafe` code. Miri needs the nightly toolchain that
`fjs/ci/config/module.f.js` pins as `miri`:

```bash
rustup toolchain install <miri> --profile minimal --component miri --component rust-src
MIRIFLAGS=-Zmiri-no-extra-rounding-error cargo +<miri> miri test -p nanvm-lib
```

Miri interprets, hundreds of times slower than a native run. A test that
takes a native run more than a few milliseconds, one of a limit, takes Miri
minutes: mark it `#[cfg_attr(miri, ignore = "too slow under Miri")]`, so that
it still runs in every other check. A test of a deep value takes its depth
from `vm::test::deep`'s `DEPTH`, which is small under Miri
([Miri coverage](./todo/miri-coverage.md)).

## 2. Coding style

Never write quadratic code, not even the first time
([DESIGN.md §1](../../doc/DESIGN.md#1-simplicity-first)): no `contains` or
linear search over a `Vec` that a loop grows, no `clone` of a growing
collection per step, no re-scan of a whole buffer per element.

### 2.1 Avoid `macro_rules!`

Avoid `macro_rules!` in Rust code. Declarative macros hide types from
rust-analyzer, break grep and jump-to-definition, and encourage "invisible code"
that contradicts FunctionalScript's preference for explicit, locally-readable
values. When per-type trait boilerplate looks like a macro candidate (e.g. one
impl block per nominal newtype, byte-identical modulo names), prefer in this
order:

1. a sealed helper trait carrying the variant choice with one-line per-type impls
   and a single blanket `impl<T: Trait>` deriving the boilerplate;
2. a `build.rs` code generator driven from a small source-of-truth table written
   in plain Rust (or a FunctionalScript module if the same table drives other
   artifacts too);
3. accept the hand-written duplication as the cost of readability.

Reach for `macro_rules!` only when no other option is materially better for
readers.

### 2.2 Avoid `vec!` and needless `Vec`s

`vec!` is a macro, so §2.1 applies, and it allocates. Where a fixed set of
values is only read, passed on or converted, write an array and convert it
directly: `[a, b].to_array()` rather than `vec![a, b].to_array()`, `[]` rather
than `Vec::new()`. If an owned `Vec` is genuinely required, say
`[a, b].to_vec()`. Collect into a `Vec` only for data whose length is not known
until run time.
