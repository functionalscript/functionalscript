# A Key Computed at Run Time Is Refused

**`a[i]` is not FunctionalScript.** `a[i]` is valid JavaScript, and
`fjs compile` refuses it by design, with `computed key is not Number(...)` at `i`.

In JavaScript `a[i]` reads whatever key `i` names, and the key may name anything the value inherits: `a["constructor"]`, `a["__proto__"]`, `a["push"]`. The compiler cannot see which, so a bracket read with a key computed at run time is refused. Where the key is an index, `a[Number(i)]` says so and reads an element; for a key of any type, the `entry` helper reads an own entry ([entries](../../../property-access/entries/README.md)).

## Examples

```js
/** @type {(a: readonly string[], i: number) => string | undefined} */
const at = (a, i) => a[i];
export default at(["x", "y"], 1);
```

JavaScript answers `y` for the same module.

## What to Write Instead

Read an element with `a[Number(i)]`, or an own entry with `entry(a, i)` ([entries](../../../property-access/entries/README.md)):

```js
/** @type {(a: readonly string[], i: number) => string | undefined} */
const at = (a, i) => a[Number(i)];
export default at(["x", "y"], 1);
```

It answers `y`. `Number(i)` makes the key an index, which reads an element and nothing an array inherits.

## Reference

- ECMA-262: [Property accessors](https://tc39.es/ecma262/#sec-property-accessors)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Property_accessors>
