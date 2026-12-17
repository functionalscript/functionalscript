# A Prototype's Method Is Refused

**`a.hasOwnProperty(k)` is not FunctionalScript.** `a.hasOwnProperty(k)` is valid JavaScript, and
`fjs compile` refuses it by design, with `prohibited member function` at `hasOwnProperty`.

Calling a method a built-in prototype defines, such as `o.hasOwnProperty(k)`, is refused: the method is found on the prototype chain, which FunctionalScript does not have, and an object can shadow it with an own entry of the same name. The built-ins the language admits are listed one by one, and these are not among them. Whether a value owns an entry is asked with the `hasEntry` helper ([entries](../../../property-access/entries/README.md)).

## Examples

```js
export default ({ a: 1 }).hasOwnProperty("a");
```

JavaScript answers `true` for the same module.

## What to Write Instead

Ask whether a value owns an entry with the `hasEntry` helper ([entries](../../../property-access/entries/README.md)):

```js
/** @type {(a: object, b: string) => boolean} */
const hasEntry = (a, b) => {
    const x = Object.getOwnPropertyDescriptor(a, b);
    return x?.enumerable === true;
};
export default hasEntry({ a: 1 }, "a");
```

It answers `true`.

## Reference

- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/hasOwnProperty>
