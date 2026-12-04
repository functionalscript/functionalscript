## One literal pool per executable

**Priority:** P2
**Status:** wip

### Problem

A generated module declared a marker, `LITERAL_POOL`, and tagged every string
and bigint literal with it: `ascii("a").in_pool(&LITERAL_POOL)`. Two literals
of one pool are one static per value, so `literal_eq` answers both ways from
the pointers: the same static is equal, two statics are not. Without the
marker only the first half holds.

The marker existed because one executable links several generated files, and
each declared its own static for a value the others also hold:

- the runtime, `nanvm/lib/src/vm/gen.runtime.rs`, holds `"length"`, `"value"`,
  `"a"` and tens more, private to `fn runtime`;
- the program holds its own, and repeats many of the runtime's.

So the shortcut never applied between a program's literal and the runtime's,
every literal carried a second word, the generated text repeated
`.in_pool(&LITERAL_POOL)` on each line, and the API carried `PooledBigInt`
and two `Pooled*` variants of `StaticString` for it. The marker is gone now;
what is left of the problem is the runtime `nanvm-lib` still ships, which the
operator corpus reads.

An executable links one runtime: runtimes are not mixed. A program can
therefore use the runtime's statics for the values they share.

### Proposal

**Decided:** the runtime is bundled into the program. A compiled module
builds its own runtime value in its own function, and the writer numbers
the literals of both in one pass, so a program and its runtime are one
static per value with no name shared across crates.

1. The writer returns a scope's literal statics apart from its lines, and
   takes the literals an earlier scope of the same function declared, so
   two scopes of one function share them.
2. A module that needs the runtime prints it before its own scope, in the
   same function: `let runtime: Any<A> = …;`. The `runtime` parameter is
   left in place and unread, so nothing that calls a module changes yet.
3. The bundled runtime is pruned to what the program can reach. A use of
   the runtime is not a graph edge but a key the writer spells, so the
   pruning is by key: the `static` entries whose ids the program names,
   `in`, `Boolean`, `structEq` and `tryFold` where it has the operator, and
   the member table whole wherever a member is called. Narrowing the
   member table waits on calls resolved at compile time
   ([direct calls](../../../fjs/edag/todo/direct-calls.md)). Measured at
   `505a679`: the runtime is about 88 KB of Rust, and about 250 generated
   modules of the repository need it, so step 2 does not land without
   this one.
4. The marker goes: `in_pool`, `LITERAL_POOL`, `literal_pool`,
   `PooledBigInt`, `load_pooled_bigint` and the `Pooled*` variants are
   removed, and two static literals compare by pointer. The operator
   corpus, whose cases are fragments run on one runtime value, builds its
   strings and bigints as copies.
5. The `runtime` parameter of a module goes, and `nanvm-lib` no longer
   ships a compiled runtime.

Rejected: the runtime's literals as public statics of `nanvm-lib` that a
program names by path. It ties every generated file to the numbering of
one revision of the library and removes nothing from the runtime.

### Several programs in one executable

Step 3 is sound only where every static literal that can meet another was
deduplicated against it. These link many separately generated modules, by
the count of files declaring a pool at `505a679`:

| Location | Generated files |
| --- | --- |
| `nanvm/harness/gen.fixtures` | 168 |
| `nanvm/lib/tests/test/gen.corpus` | 81 |
| `nanvm/harness/gen.expected` | 76 |
| `nanvm/demos/gen.samples` | 42 |

**The rule, decided:** a value of one generated program never meets a value
of another. A violation is a wrong `===`. Nothing checks it between two
generated programs; hand-written code cannot break it by accident, since
the functions that make a descriptor are `unsafe` and a generated file
wraps them for itself.

One pair breaks it today: `nanvm/harness/src/compare.rs` compares a
fixture's result with its expectation module, generated apart from it.
Without the marker an equal string of each would compare as different.
**Decided, and done:** a fixture and its expectation are printed into one
generated file and share one set of statics. They are one program, whose
`module` answers `{ actual, expected }`, so the writer declares each
literal once with nothing new to learn.

The corpus of `nanvm/lib/tests/test/gen.corpus` needs nothing: its expected
values are built by `string_any` and `bigint_any`, as copies, which compare
by content.

### Tasks

Each a pull request, in this order:

- [x] A fixture and its expectation in one file.
- [x] The writer: statics apart from lines, and literals carried from one
      scope to the next.
- [x] The runtime pruned to a program's keys.
- [x] The printer: a module with its runtime in one function, `bundled` of
      `fjs/compiler/rust/runtime`.
- [x] Every writer of a `.rs` module bundles: `fjs compile` and the
      generators of the harness, its expectations, the demos and `fjsrs`.
      The operator corpus of `nanvm/lib/tests/test/gen.corpus` is no module
      and reads the runtime it is handed until the marker goes.
- [x] Remove the marker: two static literals compare by address, and the
      operator corpus prints its strings and bigints as copies, since its
      fragments meet the statics of the runtime `nanvm-lib` ships.
- [x] Remove the `runtime` parameter: a module is `fn() -> Result`, and one
      that reads a built-in is refused where no runtime is bundled.
- [ ] Remove the runtime `nanvm-lib` ships: the operator corpus and the
      library's own tests still read it.

### Related

- [static constants](./static-constants.md)
