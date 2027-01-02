## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `exports` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a named export beside the default one
— with every output `fjs compile` makes of it: the expression graph (EDAG),
the Rust and the WebAssembly that Rust builds to. Its Run button calls the
default export with `1` and `2`, as JavaScript and as WebAssembly, and shows
what each call returned or threw.

### What Is Refused

- **Exporting `then`** is refused whatever its value (`reserved export name then`),
  and nowhere else is the name reserved ([exporting `then` is refused](../dev/then/README.md)).
- **A module with no export**, unless it ends in `throw`, is refused
  (`module exports nothing`) ([no export](../dev/no-export/README.md)). A module
  whose only exports bind no name is refused at its last `export`
  ([an export that binds nothing](../dev/empty-pattern-export/README.md)).
- **An export after `export default`**
  ([export after default](../dev/export-after-default/README.md)).
- **`export { … }` and re-exports** (`export * from`, `export { … } from`) are
  not supported yet: each name is exported with `export const` where it is
  defined ([MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/export)).

### Links

Export-list options are tracked separately in [export-lists](../../todo/export-lists.md).
