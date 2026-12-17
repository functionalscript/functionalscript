## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `index` in [`module.f.js`](./module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — the arithmetic, bitwise, logical,
`typeof` and conditional operators — with every output `fjs compile` makes
of it: the expression graph (EDAG), the Rust and the WebAssembly that Rust
builds to. Its Run button calls the default export with `1` and `2`, as
JavaScript and as WebAssembly, and shows what each call returned or threw.

### Links

- Each node's meaning is owned by [`fjs/edag/operations`](../../fjs/edag/host/operations/module.f.js), and the [`fjs/nanvm`](../../fjs/nanvm/module.f.js) corpus checks its cases against a JavaScript engine.
- Required FAST definitions are preserved by [`fjs/edag/from_fast`](../../fjs/edag/from_fast/module.f.js) under the anchoring rule.
- The lazy operators reach EDAG as described in [logical operators](../../fjs/edag/README.md#logical-operators).
- Loose equality lowering is tracked in the [loose-equality](../todo/loose-equality.md) todo.

### History

The public text lists the operators without the stages they were added in. As first written:

> Beyond unary `-` ([supported value types](../values/README.md)), the language has arithmetic (`+ - * / % **`), comparison (`=== !== > >= < <=`), and bitwise (`& | ^ ~ << >> >>>`) — Stage A, the first the language had — and, above them, the lazy operators (`&& || ??`) and the conditional (`?:`), Stage B — and `!` and `typeof`, the logical not and the type tag, the prefixes neither stage had — and `instanceof Array`, the one instance check

## Refused by design

Refused, each page showing what `fjs compile` prints and what to write instead:

- [`in` With a Computed Key Is Refused](./dev/computed-key/README.md)
- [`instanceof` Other Than `Array` Is Refused](./dev/other-classes/README.md)
- [`this` Is Refused](./dev/this/README.md)
- [Loose Equality Is Not Supported Yet](./dev/loose-equality/README.md)
