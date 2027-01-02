# Exporting a Value

This is a complete module:

```js
export default 5;
```

## The Export Object

FunctionalScript models a module as a [function](../module-function/README.md)
that returns an object containing its exports. This object corresponds to the
JavaScript module namespace object, although JavaScript modules do not explicitly
return it.

For this module, the export object is `{ default: 5 }`:

- the default export is `5`;
- a default import binds it;
- JSON and DataJS value output serialize it.

If the default export is an object, it stays inside that property: its members do
not become module exports.

## Named Exports

Named constants are exports and local bindings:

```js
export const z = [5];
export const a = z;
export default a;
```

This module returns `{ a: z, default: z, z: z }`, all three properties sharing the
same array.

- Export keys follow JavaScript namespace order: lexicographic, `default`
  included.
- Initializers follow the `const` rules: earlier bindings are available, and a
  duplicate binding is an error.
- An exported pattern exports each name it binds
  ([destructuring](../../bindings/destructuring/README.md)).

### Export Names

Every name a `const` may have can be exported, a built-in prototype's names
included, except `then`: JavaScript treats an object with a `then` function as a
promise, so `await import()` of a module exporting one would not return the
module. The export object has no prototype, as a JavaScript module namespace has
none:

| Module | Returns |
|--------|---------|
| `export const __proto__ = 7;` | `{ ["__proto__"]: 7 }`, an own property like any other export |

An importer selects such an export the same way as any other
([importing](../imports/README.md)). A local `const`, a parameter or an import
binding may be called `then` ([names](../../bindings/constants/README.md)).

## Where Exports Stand

- A module with only named exports does not require a default export:
  `export const a = 5;` returns `{ a: 5 }`.
- Unless the module ends in `throw`, it has at least one export.
- When present, `export default` is **last**. Only
  [trivia](../../lexical/whitespace/README.md), whitespace, newlines and comments,
  may follow it.
- Ordinary and exported constants may appear together, after all imports.

## Beyond JSON

A default export can be any supported value:

```js
export default { "name": "fjs", "tags": ["data", "config"] };
```

`export default` alone already expresses everything JSON expresses. What takes a
module past a tree, and past what JSON can hold at all, is the rest of the
language:

- [constants](../../bindings/constants/README.md) and [imports](../imports/README.md)
  name shared parts;
- [`bigint`](../../values/README.md) and [`undefined`](../../values/README.md) are
  values JSON has no spelling for.

## Examples

```js
export const five = 5;
export default (...a) => five * a[0];
```

Called with `1` it returns `5`; called with `2`, `10`.

## Reference

- ECMA-262: [Exports](https://tc39.es/ecma262/#sec-exports)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/export>
