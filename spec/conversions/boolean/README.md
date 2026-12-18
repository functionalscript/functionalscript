# Boolean Conversion

```js
export default [Boolean(0), Boolean("false"), Boolean([]), Boolean()];
```

`Boolean(exp)` converts its operand to a boolean. Its common runtime body is
`value => !!value`.

## Results

| Operand | Result |
|---------|--------|
| `undefined`, `null`, `false` | `false` |
| `0`, `-0`, `NaN`, `0n` | `false` |
| `""` | `false` |
| every other value | `true` |

Arrays, objects and functions are truthy, an empty array or object included.
Nonempty strings are truthy too, `"false"` and `"0"` included:

| Expression | Result |
|------------|--------|
| `Boolean("false")` | `true` |
| `Boolean("0")` | `true` |
| `Boolean([])` | `true` |
| `Boolean({})` | `true` |
| `Boolean()` | `false` |

## No Methods Are Called

The operand is evaluated once. Conversion reads no object properties and calls
neither `valueOf` nor `toString`, so an object with throwing conversion methods
is still truthy.

A failure while evaluating the operand propagates
([failure is one outcome](../../principles/README.md#failure-is-one-outcome)).

## `Boolean` Is a Reserved Global

`Boolean` is reserved under the same global-name rule as the other conversions.
A module cannot bind or shadow it, and the word has no standalone value. These
are refused, with `reserved word`:

```js
const convert = Boolean;
Boolean.prototype
```

Ordinary property names remain ordinary: `{ Boolean: 1 }.Boolean` is `1`.

## Call Shapes

The conversion is an operator, not a function
([operators and functions](../../principles/README.md#operators-and-functions)).
It takes zero or one plain operand.

| Source | Result |
|--------|--------|
| `Boolean()` | `false`: the operand is `undefined` |
| `Boolean(x)` | the conversion |
| `Boolean(a, b)`, `Boolean(...a)` | refused at the word: `Boolean takes one argument` |
| `Boolean?.(x)` | refused: `reserved word`, the operator is no value to guard |
| `a[Boolean(x)]` | refused: a computed numeric key still requires `Number(...)` |

This follows the conversion-operator arity rule rather than JavaScript's
ignored extra arguments.

## Outputs

- **EDAG**: the conversion is preserved as `['Boolean', exp]`, with no
  front-end truthiness folding. `Boolean()` is `['Boolean', ['undefined']]`.
- **Executors**: every executor runs the same common runtime body, which uses
  the logical-not operator.
- **FunctionalScript writer**: it may spell the normalized form of `Boolean()`
  as `Boolean(undefined)`.

## Examples

This page's example is a function of one number. It converts the input, an
omitted operand, a nonempty string, an empty array and an empty object:

```js
export default (...a) => [Boolean(a[0]), Boolean(), Boolean("false"), Boolean([]), Boolean({})];
```

Called with `0` it returns `[false, false, true, true, true]`; called with `1`, `[true, false, true, true, true]`.

## Reference

- [ECMA-262: ToBoolean](https://tc39.es/ecma262/#sec-toboolean)
- [MDN: Boolean](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Boolean/Boolean)
