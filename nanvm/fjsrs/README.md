# `fjsrs`

A FunctionalScript program compiled to Rust and run as a native executable,
with no JavaScript host: the first step of the
[console program](../lib/todo/console-program.md).

```sh
cargo run -p nanvm-fjsrs -- help
```

## What it is made of

| Part | What it is |
| --- | --- |
| [`src/gen.program.rs`](./src/gen.program.rs) | The program, [`fjs/nanvm/fjsrs/module.f.js`](../../fjs/nanvm/fjsrs/module.f.js), compiled by `fjs compile` to Rust: the compiler, 15 MB of it. `npm run gen` writes it; CI fails on a stale copy. |
| [`../lib/tests/test/gen.runtime.rs`](../lib/tests/test/gen.runtime.rs) | The whole runtime, which only the tests read (the program bundles its own), included by the Rust tests, with native Rust helpers for array `map`, `reduce` and `reduceRight`. |
| [`nanvm-lib`](../lib/) | The VM the program's values live in. |
| [`nanvm-effects-node`](../effects-node/) | The loop and the host that perform the effects the program answers. |
| [`src/lib.rs`](./src/lib.rs) | `run`: evaluates a compiled module, starts its `main` with the process's arguments and environment, performs the effect, and answers the exit code. |
| [`src/main.rs`](./src/main.rs) | The process around `run`. |

The program is the same source on every host. The Node `fjs` and this
executable differ in what performs the effects, not in what asks for them.

## What it does today

The program is the `fjs` command dispatch over the commands that run
natively: the stable table, which is `compile`. It answers with the text and
exit codes `fjs` gives for the same table.

```sh
cargo run --release -p nanvm-fjsrs -- compile ./example.f.js ./example.json
```

`compile <input> <output>` writes every format `fjs compile` does. With no
arguments `fjs compile` checks every `.f.js` under the directory, which asks
for an effect the native host does not perform yet, so `fjsrs` refuses it:
`operation not implemented: all`
([Node effects](../../todo/nanvm-effects-node-operations.md)).

The other commands of [`fjs/module.f.js`](../../fjs/module.f.js) are not in
the table. Two things are known to differ from `fjs` on Node:

- [speed](./todo/native-compile-speed.md): the compiler compiles itself in
  minutes where Node takes under two;
- [node ids](./todo/shared-constants-change-output.md): EDAG and Rust
  output can number their nodes differently.

## The name

`fjs` compiled to Rust. The suffix names the output of the compiler the
executable is built from; another target would be another executable beside
this one. The name a published crate's binary takes is an
[open question](../lib/todo/mvp-roadmap.md#open-questions) this does not
decide.

The generated application imports concrete NaNVM types and exposes
`pub fn module() -> Any`. The executable catches VM throws during
initialization, the call to main and effect processing. This requires Rust
panic unwinding. With aborting panics a throw terminates the process.
Each module builds its pruned runtime. Generated string literals borrow
named descriptors, one per distinct literal. [Rust output](../../fjs/compiler/README.md#rust-output)
