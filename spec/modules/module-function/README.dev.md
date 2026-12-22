## Development notes

**Status:** implemented

### Links

- Split out of the [module structure](../README.md) page.
- Linking is implemented in [`fjs/compiler/edag`](../../../fjs/compiler/edag/module.f.js).

### What Is Refused

- **A name imported from a module that ends in `throw`** is refused at link, as
  an export the module does not have.
- **A `throw` beside an export** ([a `throw` beside an export](../dev/throw-position/README.md)).
