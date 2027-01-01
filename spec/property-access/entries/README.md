# Reading an Entry at Run Time

```js
/** @type {(a: unknown, b: PropertyKey) => unknown} */
const entry = (a, b) => {
    const x = Object.getOwnPropertyDescriptor(a, b);
    return x?.enumerable ? x.value : undefined;
};
/** @type {(a: unknown, b: PropertyKey) => boolean} */
const hasEntry = (a, b) => {
    const x = Object.getOwnPropertyDescriptor(a, b);
    return x?.enumerable === true;
};
const escapes = { n: "\n", t: "\t" };
export default (...c) => hasEntry(escapes, c[0]) ? entry(escapes, c[0]) : c[0];
```

A key computed at run time is read by the **`entry` helper** and tested by the
**`hasEntry` helper**: the two functions above. A module writes them under any
three names each, or imports them from the `functionalscript` package by a
relative path, such as
`./node_modules/functionalscript/fjs/types/object/entry/module.f.js`. The
comments are types for TypeScript and may be left out; the imported `entry` has
a narrower one, which knows the type of the value under a known key.

## `entry`

`entry(a, b)` is the **value** of the enumerable own property `b` names of `a`:
a member of an object, or an element of an array or of a string.

It is `undefined` where there is none:

- a `length`, which an array, a string and a function own without enumerating
  it;
- a function's `name`, which the language keeps unobservable
  ([functions](../../functions/README.md));
- anything of a number, a boolean or a `bigint`;
- a name a prototype would give the value in JavaScript, since the descriptor is
  the value's own.

## `hasEntry`

`hasEntry(a, b)` is the **presence**: `true` where there is an entry, one holding
`undefined` included, and `false` where there is none. So `{ x: undefined }` and
`{}` come apart:

| Expression | Result |
|------------|--------|
| `hasEntry({ x: undefined }, "x")` | `true` |
| `hasEntry({}, "x")` | `false` |
| `entry({ x: undefined }, "x")` | `undefined` |
| `entry({}, "x")` | `undefined` |

## The Key

The key is converted as `Object.getOwnPropertyDescriptor` converts it:

- `entry(a, 0)` and `entry(a, "0")` read one element;
- an object key converts through its own `toString`.

A `null` or `undefined` `a` is an error, as reading a property of one is, and so
is a key whose conversion fails.

## Composing Reads

The pair composes as reads do:

```js
entry(a, b) ?? d                      // the value or a default, as a[k] ?? d is
hasEntry(a, b) ? entry(a, b) : d      // keeps an entry holding undefined
keys.filter(k => hasEntry(a, k))      // the keys present, in key order
```

The first takes the default for an entry holding `undefined` too. The second
reads twice and keeps that `undefined`.

## `hasEntry` and `in`

Presence with a constant key is the operator `"k" in a`
([`in`](../../operators/in/README.md)), as `a.k` is the read. `hasEntry` is its
computed-key spelling, with one difference the pair keeps on purpose:

| | `length` of an array or a function |
|-|-----------------------------------|
| `a.length`, `"length" in a` | read: the operators see it |
| `entry(a, "length")`, `hasEntry(a, "length")` | `undefined`, `false`: the helpers list what `Object.entries` lists, the enumerable entries |

`Object.hasOwn` and `a.hasOwnProperty(b)` are not in the language. Each asks a
different question: a non-enumerable own property, or the prototype chain.

## What the Compiler Recognizes

The helpers are exactly what they spell. The compiler recognizes each function
whole:

- its two parameters, the `const` the descriptor binds, and the `return`;
- under any three distinct names a module may bind, so no keyword and no
  reserved global;
- the keys in either spelling, and the semicolons where JavaScript inserts them.

`Object` is the reserved global no scope binds
([built-in static functions](../../built-ins/static-functions/README.md)). A
function that departs from either helper by a step is an ordinary function.

## A Function Like Any Other

Once recognized, each helper is a function like any other:

- a value, of `length` `2`, capturing nothing;
- of the identity any function has
  ([names and identity](../../functions/names-and-identity/README.md));
- passed as a value: `[a, b].map(entry)`;
- converting to its text as any function does
  ([function source](../../principles/function-text/README.md)).

## The One Computed Read

The node is the language's one read of a property by a name it computes:

- `Object` is no value a module can name, and none of its functions, `is`,
  `entries`, `keys`, `values` and `fromEntries`, reads one entry
  ([built-in static functions](../../built-ins/static-functions/README.md));
- `a[i]` stays unread ([computed keys](../computed-keys/README.md)).

Where a program knows its index to be a number, the spelling is `a[Number(i)]`,
or `a[+i]` where no `bigint` can reach it
([computed keys](../computed-keys/README.md)). `entry` is the read for a key of
any type.

## Outputs

| Output | What it writes |
|--------|----------------|
| EDAG | the node `['entry']` or `['hasEntry']`, the helper as a value; a read of a computed key is a call of it, `['()', ['entry'], [a, b]]` |
| FunctionalScript | the helper, under names of its own |
| Rust | a function the VM answers natively |
| JSON, DataJS | can evaluate calls to the helpers |

## Examples

```js
const entry = (a, b) => {
    const x = Object.getOwnPropertyDescriptor(a, b);
    return x?.enumerable ? x.value : undefined;
};
const escapes = { n: "newline", t: "tab" };
export default (...c) => entry(escapes, ["n", "x"][Number(c[0])]);
```

Called with `0` it returns `"newline"`; called with `1`, `undefined`.

## Reference

- ECMA-262: [Object.getOwnPropertyDescriptor](https://tc39.es/ecma262/#sec-object.getownpropertydescriptor)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/getOwnPropertyDescriptor>
