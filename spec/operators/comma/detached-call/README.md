# The Detached Call

```js
const o = { f: (...a) => a.length };
export default [(0, o.f)(1, 2), o.f(1, 2)];
```

The comma is the one operator that detaches a receiver.

| Source | Reading |
|--------|---------|
| `(o.m)(a)` | the method call `o.m(a)` is ([grouping](../../grouping/README.md)) |
| `(0, o.m)(a)` | reads `o.m` and calls the function it holds as a plain one |

That is JavaScript's detached call. A function of this language uses no `this`,
so it answers the detached call as it answers the method call.

## The Read Is a Read

`(0, a.at)(0)` reads a built-in prototype's member, and is refused at the key as
`a.at` alone is ([property access](../../../property-access/README.md)), where
JavaScript would throw.

## Examples

Called with no arguments the example returns `[2, 2]`.

## Reference

- ECMA-262: [Comma operator](https://tc39.es/ecma262/#sec-comma-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Comma_operator>
