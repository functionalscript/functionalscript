# Values and the Host

The **host** is the JavaScript program that imports a FunctionalScript module,
as source or as an output of `fjs compile`. FunctionalScript code cannot change a
value. A host can, so this page says what it may do.

## A Host Must Not Change a Value It Receives

A value received from a module belongs to the module too. This holds for an
export, for the result of a call, for an argument the module passes to a host's
function, and for everything inside them.

```js
export const pick = i => { const t = [10, 20]; return [t, t[Number(i)]]; };
```

`fjs compile` makes `t` once for all calls. A host that writes to it changes what
the module computes next:

| Host's code | Source on Node | `.js` output |
|-------------|----------------|--------------|
| `pick(0)[1]` | `10` | `10` |
| `pick(0)[0][0] = 99; pick(0)[1]` | `10` | `99` |

After a host has changed a value, nothing is promised about the module's later
results. The rule holds for a module run from source as well: there, an exported
`const` is one object for all its readers.

Changing means assigning, adding or deleting a property, and calling a method
that works in place, such as `push`, `sort`, `reverse` or `splice`.

## What a Host May Do

- Read the value, keep it, and pass it back to the module.
- Call a function it received.
- Compare contents, or write the value out.
- Freeze it. FunctionalScript never writes to a value, so the module works as
  before.
- Copy it and change the copy.

The copy must be deep. `{ ...user }` and `[...list]` copy one level, and what is
inside is still the module's. `structuredClone(value)` copies all levels of a
value that holds no functions. Methods that return a new array, such as
`toSorted`, leave the original as it is.

## A Host Must Not Rely on Identity

[Object identity](../identity/README.md) is the executor's to choose, and a host
sees that choice:

- two calls may return one object, so a `Map`, `Set` or `WeakMap` keyed by
  results may hold fewer entries than there were calls;
- an object that a host passes in may come back as another object of equal
  content;
- a cache that compares results with `===` stays correct, since `true` means
  equal content, but how often it hits may vary.

## What a Host Passes In

- The values of the language: primitives, arrays, plain objects and functions,
  with no getters, proxies or cycles.
- A host does not change such a value while the module may still hold it. A
  function returned by the module may have captured it.
- A function passed in answers equal arguments with equal results and has no
  effect the program could observe.
- An iterable that is not an array may be read to its end before the first step
  of a loop or by an array pattern, so it must have an end
  ([loops](../../control-flow/loops/README.md)).
