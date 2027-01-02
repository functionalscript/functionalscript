## Development notes

**Status:** implemented

### Links

- Split out of the [module structure](../README.md) page.
- Linking is implemented in [`fjs/compiler/edag`](../../../fjs/compiler/edag/module.f.js).

### In the EDAG

Before linking, a module's graph reads import `i` from its arguments:

| Import | EDAG |
|--------|------|
| the module slot | `['.', ['args'], i]` |
| a binding, selecting its export from the slot | `['.', ['.', ['args'], i], name]`, where `name` is `default` for a default import |
| an empty import list, which binds no name | the bare slot |

Linking replaces each import with the export it selects from the module that
import resolves to, applying the module to its imports, so the linked program has
no parameter left. Two imports of one module identity are one application,
shared, as [importing](../imports/README.md) requires.

### What Is Refused

- **A name imported from a module that ends in `throw`** is refused at link, as
  an export the module does not have.
- **A `throw` beside an export** ([a `throw` beside an export](../dev/throw-position/README.md)).
