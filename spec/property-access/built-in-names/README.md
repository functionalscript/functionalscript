# Built-in Names: Reads and Calls

```js
export default [[1, 2].at(0), (5).toString()];
```

FunctionalScript has no prototype chains. A name a built-in prototype gives a
value, such as `push`, `toString`, `valueOf`, `constructor`, `__proto__` and the
rest, has one rule as a read and another as a call. `length` is the exception to
both.

## As a Read

Such a name is a compilation error as the key of an access, in either spelling,
with `prohibited property name`:

```js
o.toString
o["toString"]
```

JavaScript would find a function there and this language nothing, and a module
must mean one thing in both.

The rule refuses reading such a name, not owning it: an object literal may hold
one, `{ toString: 1 }`
([property keys](../../values/objects/README.md#property-keys)).

The same names are refused as the key of `"k" in o`, the presence check
([`in`](../../operators/in/README.md)).

## As a Call

A method call has a rule of its own.

| Call | Result |
|------|--------|
| `a.push(1)`, `a.valueOf()` and the other prohibited calls | a compilation error, `prohibited member function`, each with its own reason |
| `a.toString()`, `[1, 2].at(0)`, `a.map(f)`: every other prototype name but `length` | calls the receiver type's built-in, as in JavaScript |

For an allowed call, as in JavaScript:

- an own property of the name shadows the built-in;
- a type without the built-in throws.

The read stays refused where the call is allowed, since a detached built-in is a
function that only fails.

## `length`

`length` is on neither list:

| Source | Result |
|--------|--------|
| `a.length` | read: an array, a string and a function own it |
| `"length" in []` | `true`, as in JavaScript |
| `a.length(1)` | calls whatever `a` owns there, as JavaScript does |

So a function an object holds under `length` is called. Anything else throws the
`TypeError` JavaScript throws: an array's, a string's or a function's `length` is
a number.

## Examples

The example is `[1, "5"]`.

## Reference

- ECMA-262: [Property accessors](https://tc39.es/ecma262/#sec-property-accessors)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Inheritance_and_the_prototype_chain>
