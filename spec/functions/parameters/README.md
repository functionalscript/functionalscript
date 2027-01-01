# Parameters

```js
const f = (x, y = 10, ...rest) => [x, y, rest.length];
```

## Fixed and Rest Parameters

- **Fixed names bind positional arguments.** A missing argument is `undefined`,
  and extra arguments are permitted.
- **The rest parameter** is the array of arguments after the fixed prefix. Each
  invocation has its own rest array, and repeated reads within it return the same
  array.
- **Parameters may shadow outer names.** They are distinct from one another and
  from the body's declarations.
- **Each one, fixed or rest, is a name** by the
  [binding rule](../../bindings/constants/README.md): `(from, then) => [from, then]`
  is a function.

## Defaults

A default, `= value`, may follow a fixed parameter, a name or a pattern:

| Argument | The parameter is |
|----------|------------------|
| missing, or passed as `undefined` | the default |
| anything else, `null` included | the argument |

### When a Default Is Evaluated

The default is evaluated only where it is taken, at each call, before the body,
whether or not the body goes on to read the parameter. The parameter is an entry
of the body, as a `const` is:

| Function | Behaviour |
|----------|-----------|
| `(a = {}) => a` | an empty object when called without `a` |
| `(a = null.x) => a` | throws only when called without `a` |
| `(a, b = null.x) => a === 5 ? b : a` | throws when called without `b`, `f(6)` included, as JavaScript's does |

### What a Default Reads

A default is resolved in the function's own scope, before the body. It reads:

- the scopes around the function, through the function's frame as the body does;
- the function itself;
- the parameters before it: `(a, b = a) => b`.

### Lowering

A parameter from the first default on is read as the argument it is, past the
function's `length`, so the graph needs no node of its own:

| Source | Lowered form, which the outputs write |
|--------|----------------------------------------|
| `(a = 5) => a` | `(a = undefined) => a === undefined ? 5 : a` |
| `(a = 5, ...r) => …` | `(a = undefined, ...r) => …` with the test |

- A default of `undefined` is no test at all.
- Before a rest parameter it is the same parameter, and the rest array is the
  arguments after it, as JavaScript's is. The graph's function says how many such
  parameters stand before its rest array.

## `length`

`f.length` is the number of fixed parameters before the first parameter with a
default, as JavaScript's is. Unused parameters count, a pattern counts as one, and
rest adds zero:

| Function | `length` |
|----------|----------|
| `(a, b = 1, c) => 0` | `1` |
| `({ a = 5 }) => a` | `1`: a default inside a pattern does not end the count |
| `({ a = 5 } = {}) => a` | `0` |

The first pattern form throws for an omitted or `null` argument. The second
permits an omitted argument and still throws for `null`
([destructuring](../../bindings/destructuring/README.md)).

### At Most 16

A function has **at most 16** fixed parameters, every one written counted,
defaulted or not. Wider data reads better as an array or an object, and a rest
parameter still takes any number of arguments.

## An Empty Parameter List

An empty parameter list binds no name at all, so a body written under one cannot
reach its arguments: the arguments array is named by the parameter and by nothing
else.

Nothing else tells the two lists apart:

- `() => 1` and `(...args) => 1` denote one function, the one node
  `['=>', 0, [], 1]`, though each arrow written is a function of its own
  ([names and identity](../names-and-identity/README.md));
- a body `const` may take the name a parameter would have taken, there being no
  parameter to collide with.

## Examples

```js
const f = (x, y = 10, ...rest) => [x, y, rest.length];
export default (...a) => [f(a[0]), f(a[0], a[0] * 2, 7, 8)];
```

Called with `1` it returns `[[1, 10, 0], [1, 2, 2]]`; called with `4`, `[[4, 10, 0], [4, 8, 2]]`.

## Reference

- ECMA-262: [Parameter lists](https://tc39.es/ecma262/#sec-parameter-lists)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/rest_parameters>
