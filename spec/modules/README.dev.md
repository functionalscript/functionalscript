## Development notes

**Status:** implemented

### Demo

No programs yet: this page's accepted and refused examples are a follow-up.

### Links

- [DataJS](../datajs/README.md), whose `;` rule the page compares.
- The statement forms the language does not have yet are in [`spec/todo/`](../todo/README.md).
- The reader that checks where a line begins is [`fjs/compiler/parser`](../../fjs/compiler/parser/README.md).
- Linking is implemented in [`fjs/compiler/edag`](../../fjs/compiler/edag/module.f.js).

## Refused by design

Refused by design, each page showing what `fjs compile` prints and what to write instead:

- [An Export That Binds Nothing Is Refused](./refused/empty-pattern-export/README.md)
- [An Empty Statement Is Refused](./refused/empty-statements/README.md)
- [An Export After `export default` Is Refused](./refused/export-after-default/README.md)
- [`export let` Is Refused](./refused/export-let/README.md)
- [Exporting `then` Is Refused](./refused/exports/then/README.md)
- [An Import After an Export Is Refused](./refused/import-after-export/README.md)
- [A Module With No Export Is Refused](./refused/no-export/README.md)
- [A `throw` Beside an Export Is Refused](./refused/throw-position/README.md)
