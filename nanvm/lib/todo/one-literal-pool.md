## One literal pool per executable

**Priority:** P2
**Status:** wip

### Problem

A generated module declares a marker, `LITERAL_POOL`, and tags every string
and bigint literal with it: `ascii("a").in_pool(&LITERAL_POOL)`. Two literals
of one pool are one static per value, so `literal_eq` answers both ways from
the pointers: the same static is equal, two statics are not. Without the
marker only the first half holds.

The marker exists because one executable links several generated files, and
each declares its own static for a value the others also hold:

- the runtime, `nanvm/lib/src/vm/gen.runtime.rs`, holds `"length"`, `"value"`,
  `"a"` and thirty more, private to `fn runtime`;
- the program holds its own, and repeats many of the runtime's.

So the shortcut never applies between a program's literal and the runtime's,
every literal carries a second word, the generated text repeats
`.in_pool(&LITERAL_POOL)` on each line, and the API carries `PooledBigInt`
and two `Pooled*` variants of `StaticString` for it.

An executable links one runtime: runtimes are not mixed. A program can
therefore use the runtime's statics for the values they share.

### Proposal

1. The runtime generator writes the runtime's literals as public statics of
   `nanvm-lib`, one per value.
2. The Rust writer knows that list, being of the same revision. A program
   literal whose value is in it is printed as a path to the runtime's static;
   only the rest are declared by the program.
3. With that, every static literal of a program and its runtime is one static
   per value. The marker goes: `in_pool`, `LITERAL_POOL`, `literal_pool`,
   `PooledBigInt`, `load_pooled_bigint` and the `Pooled*` variants are
   removed, and two static literals compare by pointer.

### Open question: several programs in one executable

Step 3 is sound only where every static literal that can meet another was
deduplicated against it. These link many separately generated modules:

| Location | Generated files |
| --- | --- |
| `nanvm/harness/gen.fixtures` | 168 |
| `nanvm/lib/tests/test/gen.corpus` | 81 |
| `nanvm/harness/gen.expected` | 76 |
| `nanvm/demos/gen.samples` | 42 |

One pair does exchange values today: `nanvm/harness/src/compare.rs` compares
a fixture's result with its expectation module, generated apart from it.
Without the marker an equal string of each would compare as different.

The choices:

- **State the rule.** A value of one generated program never meets a value
  of another. The expectation printers (`fjs/nanvm/expected`, the corpus)
  then build their strings and bigints as copies, not statics, which the
  content comparison handles. The rule is unenforced: a violation is a wrong
  `===`, silently, which
  [DESIGN.md §10](../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)
  speaks against.
- **Keep a marker where programs are mixed.** Steps 1 and 2 land; the marker
  stays, shared by a program and its runtime.

Steps 1 and 2 do not depend on the answer.

### Tasks

- [ ] Runtime literals as public statics of `nanvm-lib`.
- [ ] The Rust writer prints a runtime literal as a path to its static.
- [ ] Decide the question above.
- [ ] Remove the marker, or narrow it, as decided.
- [ ] Time the compiler compiled by itself before and after.

### Related

- [static constants](./static-constants.md)
