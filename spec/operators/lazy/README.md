# Lazy Operators

```js
export default (...a) => [a[0] && a[1], a[0] || a[1], a[0] ?? a[1], a[0] ? a[1] : a[2]];
```

The lazy operators establish their right operand only when the left decides
nothing.

| Operator | Establishes the right operand when the left is |
|----------|-----------------------------------------------|
| `a && b` | truthy |
| `a \|\| b` | falsy |
| `a ?? b` | `null` or `undefined` |

They yield the last operand they established, not a boolean:

| Expression | Result |
|------------|--------|
| `0 && 2` | `0` |
| `1 && 2` | `2` |

The conditional `a ? b : c` establishes exactly one of its arms, as JavaScript
does.

## A `const` Behind a Lazy Position

A `const` reached only through such a position is still evaluated when the
module loads, as its own statement:

```js
const c = null.x;
export default [a && c, b && c];
```

This throws at load in both languages, whatever `a` and `b` are. The
[failure contract](../../principles/README.md#failure-is-one-outcome) says what
an implementation may reorder around that. Being reached only through a lazy
position is not what decides whether a `const` runs; the
[anchoring rule](../anchoring/README.md) does.

## Examples

Called with `0`, `1` and `2` the example returns `[0, 1, 0, 2]`.

## Reference

- ECMA-262: [Binary logical operators](https://tc39.es/ecma262/#sec-binary-logical-operators) and [the conditional operator](https://tc39.es/ecma262/#sec-conditional-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Logical_AND>
