# A Prototype's Name Is Refused

**`a.toString` is not FunctionalScript.** `a.toString` is valid JavaScript, and
`fjs compile` refuses it by design, with `` `toString` cannot be read as a property, since JavaScript defines it on built-in values; call it, `a.toString(…)`, or read your own property with the `entry` helper (specification: property-access/entries) `` at `toString`.

A property name that a built-in prototype defines, `toString`, `push`, `constructor` and the rest, is refused as a read: in JavaScript `{}.toString` finds a function on `Object.prototype`, which FunctionalScript does not have, so the read would answer something the value does not own. `length` is the one exception. To read what a value owns under such a name, the `entry` helper does ([entries](../../entries/README.md)).

## Examples

```js
export default typeof {}.toString;
```

JavaScript answers `function` for the same module.

## What to Write Instead

Read an own entry with the `entry` helper ([entries](../../entries/README.md)):

```js
/** @type {(a: object, b: string) => unknown} */
const entry = (a, b) => {
    const x = Object.getOwnPropertyDescriptor(a, b);
    return x?.enumerable ? x.value : undefined;
};
export default typeof entry({}, "toString");
```

It answers `undefined`. `{}` owns no `toString`, so the read is `undefined`.

## Reference

- ECMA-262: [Property accessors](https://tc39.es/ecma262/#sec-property-accessors)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/toString>


## Development notes

**Status:** refused by design

The row `acc.prototype-name` of [refused constructs](../../../todo/refused-constructs.md)
registers the refusal, and [property accessor](../../../todo/2330-property-accessor.md) gives its reason.

### Demo

The demo on this page compiles [`sample.mjs`](./sample.mjs), the module
above, with this build's `fjs compile`, and shows the line it prints and the
token it refuses. Below that it shows what JavaScript answers for the same
module: `function`. Its replacement is [`alternative.f.js`](./alternative.f.js), the module in *What to Write Instead*.

### A Better Message

Today `fjs compile` prints `` `toString` cannot be read as a property, since JavaScript defines it on built-in values; call it, `a.toString(…)`, or read your own property with the `entry` helper (specification: property-access/entries) `` at the refused token. The demo
proposes what it should print instead: the reason at the same token, what
JavaScript does there, and the allowed spelling, the line
`alternative.f.js` writes, as `help`. The page compiles the alternative
too, so the suggestion is one the compiler accepts.
