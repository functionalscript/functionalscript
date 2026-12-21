# Calls

```js
const add = (...x) => (...y) => x[0] + y[0];
const o = { m: (...v) => [v.length, ...v] };
export default [add(1)(10), o.m(1, 4)];
```

A function is **called** as JavaScript calls one:

| Call | Receiver |
|------|----------|
| `f(a, b)` | none |
| `o.m(a)` | `o` |

## A Call Is a Step

A call is a step after a value, as a property access is, and what a step applies
to is everything written before it:

| Source | Calls |
|--------|-------|
| `f(1)(2)` | what `f(1)` returns |
| `o.m(1).n(2)` | `n` on what `o.m(1)` returned |

## Arguments

The arguments are the list an array holds, a trailing comma and a
[spread](../../values/arrays/README.md#spread) included:

- `f(...a, 4)` passes `a`'s elements and then `4`;
- `(...r) => f(...r)` forwards the values and never the array, since every callee
  builds its own rest array from the arguments.

## Parentheses Keep the Receiver

Parentheses around the property keep the property reference, so they do not drop
the receiver. Only detaching the value loses it:

| Source | Receiver |
|--------|----------|
| `o.m(a)` | `o` |
| `(o.m)(a)` | `o`: the same program as `o.m(a)`, down to the graph it compiles to ([grouping](../../operators/grouping/README.md)) |
| `(0, o.m)(a)` | none: the comma operator calls the function `o.m` holds as a plain one ([comma](../../operators/comma/README.md)) |

Every other call written on a property is a call with a receiver.

## Method Calls

A method call's property is the access's, but its key is judged by the call rule,
not the read rule ([built-in names](../../property-access/built-in-names/README.md)):
a member function the language admits is called by the receiver's type.

The represented interpreters and the native VM implement the admitted
[member functions](../../built-ins/member-functions/README.md), including the
function text the
[exception](../../principles/README.md#function-source-representation-exception)
adopts.

## Outputs

| Output | Writes |
|--------|--------|
| EDAG | the call's node |
| Rust | code that runs it through nanvm-lib |
| FunctionalScript | `f(a)` or `a.b(c)` |
| JSON, DataJS | the evaluated result, provided the selected data holds no function ([output](../../command-line/output/README.md)) |

## Examples

```js
const add = (...x) => (...y) => x[0] + y[0];
const o = { m: (...v) => [v.length, ...v] };
export default (...a) => [add(a[0])(10), o.m(...[a[0], 4], 5)];
```

Called with `1` it returns `[11, [3, 1, 4, 5]]`; called with `3`, `[13, [3, 3, 4, 5]]`.

## Reference

- ECMA-262: [Function calls](https://tc39.es/ecma262/#sec-function-calls)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions>
