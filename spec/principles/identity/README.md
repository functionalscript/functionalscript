# Object Identity

Two arrays or objects made separately may be one object in FunctionalScript,
where JavaScript always makes two.

```js
const make = () => [1];
export const same = () => make() === make();
export default same();
```

A JavaScript engine running this source answers `false` from `same()`. The
module that `fjs compile` writes to `.js` answers `true`: `make` reads no
argument, so its array is made once, when the module is compiled.

## What Compares Identity

- `===` and `!==` with an array, an object or a function on both sides;
- `Object.is`;
- `switch`, which matches a `case` as `===` does;
- the array methods `includes`, `indexOf` and `lastIndexOf`;
- a [reference map](../../built-ins/reference-map/README.md), which finds a key
  by its identity.

Comparing primitives is not affected. `NaN === NaN` is `false`, `0 === -0` is
`true`, and `"a" === "a"` is `true`, as in JavaScript.

## What Is Promised

**If a comparison answers `true`, the two values have equal content.** So values
of different content are never one object.

Two values of equal content that were made separately may compare either way. A
`false` therefore does not say that the contents differ.

## Equal Content

| Values | Equal when |
|--------|------------|
| primitives | `Object.is` answers `true`: `NaN` equals `NaN`, and `0` differs from `-0` |
| arrays | the lengths are equal, and so are the elements at each index |
| objects | `Object.entries` lists the same keys in the same order, with equal values |

`{ a: 1, b: 2 }` and `{ b: 2, a: 1 }` have different content, since a program can
read the order of the keys. An array and an object always differ.

Functions follow [their own page](../../functions/names-and-identity/README.md).

## A Semantic Exception

A successful FunctionalScript program gives the same result as JavaScript
([compatibility with JavaScript](../compatibility/README.md)). Object identity is
a semantic exception to that rule. It applies to every FunctionalScript executor
and to every output of `fjs compile`.

The exception reaches whatever is computed from a comparison, numbers included:

```js
const make = () => [1];
export const other = x => make() === make() ? x + 1 : x;
```

`other(4)` is `4` when a JavaScript engine runs the source, and `5` in the module
that `fjs compile` writes.

The exception covers those differences and nothing else:

- a program whose result does not depend on such a comparison is not affected;
- the exception adds no syntax and no API.

## Not a Stable Choice

Which equal values are one object is the executor's to choose. The choice may
differ between two executors, between two versions of one compiler, and between
two places in one program. For example, the compiler stops evaluating a function
ahead of time after a number of steps, so a longer loop inside `make` can turn
the answer of `same()` from `true` to `false`.

## What to Write Instead

To compare content, call `structEq`. For values that hold no functions it gives
one answer on every executor and in JavaScript:

```js
import { structEq } from './node_modules/functionalscript/fjs/types/object/struct_eq/module.f.js';
const make = () => [1];
export default structEq(make(), make()); // true
```

To tell two values apart, give them different content, such as a number of their
own. Do not make an empty object to serve as a unique mark: another one may be
the same object.

A comparison by identity is still useful to skip work: when it answers `true`,
the contents need no comparing.

## Reference

- ECMA-262: [IsStrictlyEqual](https://tc39.es/ecma262/#sec-isstrictlyequal),
  [SameValue](https://tc39.es/ecma262/#sec-samevalue)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Equality_comparisons_and_sameness>
