# Captures and Self Recursion

```js
const base = [10];
const add = (...a) => (...b) => a[0] + b[0];
export default [add(1)(2), ((...a) => base[0] + a[0])(5)];
```

Captures are JavaScript's closures, not a feature of this language's own.

## Captures

A name the body reads from a scope around it is a **capture**, as a JavaScript
closure's is:

- a `const`;
- an import;
- an enclosing function's parameter;
- an enclosing body's `const`.

### The Frame

The function's frame is the array of the captured values:

- each value once, however many bindings or references reach it;
- in the order the body first names them;
- built where the function is written.

The body reads a capture as a slot of the frame, and a nested function captures
through its parent. Nothing mutates, so a frame copied when the function is made
is unobservable from a closure over the scope.

A captured primitive is written into the body instead, as a `const` holding one
is wherever it is read, since it has nothing to share.

## Self Recursion

A function that names itself reaches itself:

```js
const fact = n => n < 2 ? 1 : n * fact(n - 1);
export default fact(5); // 120
```

The inner `fact` is the function itself, the EDAG's `["self"]`.

- **Only as the whole value.** The name is the function's own only where the
  function is the whole value of the `const`, a module's or a body's.
- **Shadowing.** The function's own name comes after the names its body binds,
  as in JavaScript: a parameter or a body `const` of the same word shadows it.
- **Nested functions** capture the name as they capture any other value around
  them, so `const f = x => () => f(x);` recurs through the inner function.
- **Mutual recursion.** Consecutive mutually recursive functions share one capture
  frame and may name any member of their
  [function group](../../bindings/constants/README.md#function-groups).

## Examples

```js
const scale = 3;
const adder = (...x) => (...y) => x[0] + y[0] * scale;
export default (...a) => adder(a[0])(2);
```

Called with `1` it returns `7`; called with `10`, `16`.

## Reference

- ECMA-262: [Function objects](https://tc39.es/ecma262/#sec-function-objects)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures>
