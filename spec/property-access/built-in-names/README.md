# Built-in Names: Reads and Calls

```js
export default [[1, 2].at(0), (5).toString()];
```

A member function the language admits, such as `toString`, `at` or `map`, is
called as JavaScript calls it: `a.toString()`, `[1, 2].at(0)` and `a.map(f)` call
the receiver type's built-in. The admitted member functions are listed in
[member functions](../../built-ins/member-functions/README.md). As in JavaScript:

- an own property of the name shadows the built-in;
- a type without the built-in throws.

FunctionalScript has no prototype chains, so such a name is a call, not a value
to read. An object literal may still own one, `{ toString: 1 }`
([property keys](../../values/objects/README.md#property-keys)). `length` is the
exception.

## `length`

`length` is no built-in here: an array, a string and a function own it.

| Source | Result |
|--------|--------|
| `a.length` | read as an own property |
| `"length" in []` | `true`, as in JavaScript ([`in`](../../operators/in/README.md)) |
| `a.length(1)` | calls whatever `a` owns there, as JavaScript does |

So a function an object holds under `length` is called. Anything else throws the
`TypeError` JavaScript throws: an array's, a string's or a function's `length` is
a number.

## Examples

The example is `[1, "5"]`.

## Reference

- ECMA-262: [Property accessors](https://tc39.es/ecma262/#sec-property-accessors)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Inheritance_and_the_prototype_chain>
