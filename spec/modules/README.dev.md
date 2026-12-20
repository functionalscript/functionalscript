## Development notes

**Status:** implemented

### Demo

No programs yet: this page's accepted and refused examples are a follow-up.

### What Is Refused

- **An empty statement.** `;;` is valid JavaScript, refused by design: one `;`
  ends one statement ([an empty statement is refused](./dev/empty-statements/README.md)).
  It is all FunctionalScript refuses from JavaScript among DataJS's statement
  shapes.
- **Two statements on one line with no `;`.** `const a = 1 export default a;` is an
  error in both languages, reported at `export`, exactly as it was when the `;`
  was required.
- **A name imported from a module that ends in `throw`** is refused at link, as
  an export the module does not have.

### Grammar

The grammar admits an omitted `;` by making the `;` optional and looking no
further, which one symbol of lookahead still decides: `;` begins no statement
and no statement's continuation. Whether the token after an omitted `;` begins a
line is a fact the token carries, and the reader checks it there.

### Links

- [DataJS](../datajs/README.md), whose `;` rule the page compares.
- The statement forms the language does not have yet are in [`spec/todo/`](../todo/README.md).
- The reader that checks where a line begins is [`fjs/compiler/parser`](../../fjs/compiler/parser/README.md).
- Linking is implemented in [`fjs/compiler/edag`](../../fjs/compiler/edag/module.f.js).

## Refused by design

Refused by design, each page showing what `fjs compile` prints and what to write instead:

- [An Export That Binds Nothing Is Refused](./dev/empty-pattern-export/README.md)
- [An Empty Statement Is Refused](./dev/empty-statements/README.md)
- [An Export After `export default` Is Refused](./dev/export-after-default/README.md)
- [`export let` Is Refused](./dev/export-let/README.md)
- [Exporting `then` Is Refused](./dev/then/README.md)
- [An Import After an Export Is Refused](./dev/import-after-export/README.md)
- [A Module With No Export Is Refused](./dev/no-export/README.md)
- [A `throw` Beside an Export Is Refused](./dev/throw-position/README.md)
