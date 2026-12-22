## Development notes

**Status:** implemented

### Demo

The compiler demo offers `Switch` and `Loop with switch` in
[`module.f.js`](../module.f.js), with their real outputs.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a terminating `switch` with a shared
`case`, and a `default` that throws — with every output `fjs compile` makes
of it: the expression graph (EDAG), the Rust and the WebAssembly that Rust
builds to. Its Run button calls the default export with `0`, `1`, `2` and
`3`, as JavaScript and as WebAssembly, and shows what each call returned or
threw.

### What Is Refused

Programs JavaScript admits that are refused rather than read another way:

- **A case block that does not terminate,** `case 1: { const x = 1; }`. In
  JavaScript the statements fall through into the next case, which is the mistake
  `switch` is known for, a forgotten `break`; the block rule prevents it the way
  the guard's does, by asking every branch to say where it ends. In a loop body,
  reaching the closing brace and falling into the next case is refused the same
  way.
- **A case without braces,** `case 1: return 1;`, refused at the `return`. A
  declaration written there lives in the scope of the whole `switch` in
  JavaScript, visible to every case and in its temporal dead zone for the ones
  before it, the statement's other known mistake; the braces make each block's
  scope its own.
- **`break` outside loop-body switches,** refused as the word it is: with
  terminating blocks there is nothing for it to do.
- **A `default` that is not last,** refused at the `default`. JavaScript admits it
  anywhere, with the same meaning once every branch terminates, so the position
  says nothing, and last is the one spelling.
- **A label stacked with the `default`:** `case a: default: { … }` is refused at
  the `default`, and `default: case a: { … }` at the `case`. JavaScript reads the
  two as one clause, whose block runs on `a` and on no match alike, so the label
  never changes which block runs and is written only by mistake; its one effect,
  that `a` is evaluated on the way, is what an unused `const` spells on purpose.
- **A switch with no case,** `switch (e) {}`, refused at its `}`, and one with a
  `default` alone, refused at the `default`. Either is the block it abbreviates, a
  `const` nothing reads and then the statements, which the language spells as
  that; a switch that tests nothing is what deleting the last case leaves behind.
- **A statement after a terminal function-body switch that has a `default`,**
  refused at the statement: unreachable, as one after `return` is.
- **A `;` after the `}`:** the empty statement, refused as it is after a guard's
  `}` ([module structure](../../modules/README.md)).
- **After a switch without `default`, a word the block has already read from an
  enclosing scope** (in a statement before the switch, in the discriminant, in a
  label or in a case block) bound again (`capture shadowed`): in JavaScript every
  such read would have named the later `const` before its declaration.

An error in both languages:

- **After a switch without `default`, a name the block has bound** (a parameter,
  a `const` before the switch) bound again (`duplicate id`).

Duplicate labels are not refused: telling two labels apart in general is analysis
the compiler does not do.

### Links

- The plan for further `switch` forms is [`spec/todo/3230-switch.md`](../../todo/3230-switch.md).
- The refusals follow [DESIGN.md §10](../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle).
