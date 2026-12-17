# A Prototype's Name Is Refused

**`a.toString` is not FunctionalScript.** `a.toString` is valid JavaScript, and
`fjs compile` refuses it by design, with `prohibited property name` at `toString`.

A property name that a built-in prototype defines, `toString`, `push`, `constructor` and the rest, is refused as a read: in JavaScript `{}.toString` finds a function on `Object.prototype`, which FunctionalScript does not have, so the read would answer something the value does not own. `length` is the one exception. To read what a value owns under such a name, the `entry` helper does ([entries](../../../property-access/entries/README.md)).

## Examples

```js
export default typeof {}.toString;
```

JavaScript answers `function` for the same module.

## What to Write Instead

Read an own entry with the `entry` helper ([entries](../../../property-access/entries/README.md)):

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
