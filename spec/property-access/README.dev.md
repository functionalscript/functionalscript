## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `index` in [`module.f.js`](./module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — a property read with `.`, a computed
index, and a string key — with every output `fjs compile` makes of it: the
expression graph (EDAG), the Rust and the WebAssembly that Rust builds to.
Its Run button calls the default export with `0` and `1`, as JavaScript and
as WebAssembly, and shows what each call returned or threw.

### Links

- A numeric key is the number's normalized spelling in [DataJS](../datajs/README.md#normalized-form).
- The prototype names, and which member functions are prohibited and which allowed, are held by [`fjs/js/prototype`](../../fjs/js/prototype/module.f.js); [its README](../../fjs/js/prototype/README.md) has one row per prohibited member function, with the reason.
- The reasons for refusing a prototype name and a key computed at run time are recorded in [property-accessor](../todo/2330-property-accessor.md).

## Refused by design

Refused by design, each page showing what `fjs compile` prints and what to write instead:

- [A Prototype's Method Is Refused](../refused/property-access/prototype-calls/README.md)
- [A Prototype's Name Is Refused](../refused/property-access/prototype-names/README.md)
- [A Key Computed at Run Time Is Refused](../refused/property-access/runtime-keys/README.md)
