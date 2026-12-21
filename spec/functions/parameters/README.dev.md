## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `parameters` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a fixed parameter, a default and a
rest parameter — with every output `fjs compile` makes of it: the expression
graph (EDAG), the Rust and the WebAssembly that Rust builds to. Its Run
button calls the default export with `1` and `4`, as JavaScript and as
WebAssembly, and shows what each call returned or threw.

### What Is Refused

Errors in both languages:

- **A parameter that is no binding name:** `(eval) => 1` and `(...let) => 1`.
- **Repeated parameters, or a parameter colliding with a body declaration.**
- **A default reading a later parameter or itself.** JavaScript throws when the
  default is taken; this compiler refuses it rather than reading a scope around
  the function: `const not found` where no scope around binds the name, and
  `capture shadowed` at the parameter where one does, a read inside a function
  the default writes included.

Refused by design:

- **A body `const` that shadows a name a default read** (`capture shadowed`), as
  one that shadows a name the body read is.
- **A 17th fixed parameter** is a compile error, and every writer refuses an EDAG
  function whose `length` is above 16.
- **A word the empty list does not spell** is unbound, as any other unbound word
  is: the arguments array has no other name.

### Links

- Default parameters are designed in [default parameters](../../todo/3125-default-parameters.md).
- How many such parameters stand before a function's rest array is the `option` of [the function node](../../../fjs/edag/README.md#nodes).

### Implementation

The EDAG interpreters retain the function's length, body and evaluated captures as represented values; conversion to ordinary runtime callables happens at an explicit target compile/load boundary ([EDAG values](../../../fjs/edag/values.md#runtime-compilation)).
