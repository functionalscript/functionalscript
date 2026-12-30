## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `objects` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — an object literal with an identifier
key, a string key and a computed key — with every output `fjs compile` makes
of it: the expression graph (EDAG), the Rust and the WebAssembly that Rust
builds to. Its Run button calls the default export with `1` and `2`, as
JavaScript and as WebAssembly, and shows what each call returned or threw.

### Links

The rule that a module cannot read `o.__proto__`, and that there are no prototype chains at run time, is in the [property-accessor](../../todo/2330-property-accessor.md) todo.

### Approval

`sergey-shandar` approved the design in [#2828](https://github.com/functionalscript/functionalscript/pull/2828#issuecomment-6111260970), as [DESIGN.md §12](../../../doc/DESIGN.md#new-language-features-start-with-a-todo) requires.

### What Is Refused

**Shorthand.** The shorthand's name is resolved and refused as any reference is:

| Source | Why |
|--------|-----|
| `{ b }`, with nothing binding `b` | an unbound reference |
| `{ typeof }` | a reserved word |
| `{ NaN }` | `NaN`, `Infinity` and `undefined` denote a value and name no binding |
| `{ "a" }`, `{ ["a"] }` | the key alone is no reference |

**Members holding `undefined`.** A `.json` output refuses `{ x: undefined }`
rather than drop the member the way `JSON.stringify` does
([output](../../command-line/output/README.md)).

**BigInt literal keys.** A BigInt literal property name, such as `{ 1n: 1 }`, is
not supported yet.

**The `__proto__` key.** The two keyed spellings that set a prototype in
JavaScript are valid JavaScript and refused by design, with
`__proto__ requires the computed key form`:

```js
export default { __proto__: 1 };    // error
export default { "__proto__": 1 };  // error
export default { ["__proto__"]: 1 }; // ok
```

The bracketed form is the workaround: it is how a module holds a property
actually named `__proto__`. FunctionalScript has no prototype chains at run time,
so a spelling whose only meaning is "assign a prototype" has no meaning to give.
Rejecting it is the whitelist principle rather than a special case, and it keeps
principle 2: a module means on the FunctionalScript VM what it means on any other
JavaScript engine.

The module parser refuses the spelling rather than give a module a value no
JavaScript engine would give it. The identifier spelling is not a key in either
language: no JSON document contains one, so `{ __proto__: 1 }` is an error
whatever the input file is called.

A value may still carry a `__proto__` property; what a module cannot do is *read*
it with `o.__proto__`, which [property access](../../property-access/README.md)
refuses.
