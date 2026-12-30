# A Key Computed at Run Time Is Refused

**`a[i]` is not FunctionalScript.** `a[i]` is valid JavaScript, and
`fjs compile` refuses it by design, with ``a computed key must be `Number(…)`: write `a[Number(i)]` for an index; for a string key use the `entry` helper (specification: property-access/entries)`` at `i`.

In JavaScript `a[i]` reads whatever key `i` names, and the key may name anything the value inherits: `a["constructor"]`, `a["__proto__"]`, `a["push"]`. The compiler cannot see which, so a bracket read with a key computed at run time is refused. Where the key is an index, `a[Number(i)]` says so and reads an element; for a key of any type, the `entry` helper reads an own entry ([entries](../../entries/README.md)).

## Examples

```js
/** @type {(a: readonly string[], i: number) => string | undefined} */
const at = (a, i) => a[i];
export default at(["x", "y"], 1);
```

JavaScript answers `y` for the same module.

## What to Write Instead

Read an element with `a[Number(i)]`, or an own entry with `entry(a, i)` ([entries](../../entries/README.md)):

```js
/** @type {(a: readonly string[], i: number) => string | undefined} */
const at = (a, i) => a[Number(i)];
export default at(["x", "y"], 1);
```

It answers `y`. `Number(i)` makes the key an index, which reads an element and nothing an array inherits.

## Reference

- ECMA-262: [Property accessors](https://tc39.es/ecma262/#sec-property-accessors)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Property_accessors>


## Development notes

**Status:** refused by design

The row `acc.runtime-key` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [property accessor](../../../todo/2330-property-accessor.md) gives its reason.

### Demo

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module
above, with this build's `fjs compile`, and shows the line it prints and the
token it refuses. Below that it shows what JavaScript answers for the same
module: `y`. Its replacement is [`alternative.f.js`](./alternative.f.js), the module in *What to Write Instead*.

### A Better Message

Today `fjs compile` prints ``a computed key must be `Number(…)`: write `a[Number(i)]` for an index; for a string key use the `entry` helper (specification: property-access/entries)`` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
