# Computed Keys

```js
const xs = [10, 20];
export default [xs[Number("1")], "abc"[Number(true)], xs[Number("x")]];
```

A key computed at run time is the conversion `a[Number(i)]`
([number conversion](../../conversions/number/README.md)): the property the
number names, its string as JavaScript gives it.

| Expression | Result |
|------------|--------|
| `xs[Number("1")]` | the element `xs[1]` reads |
| `"abc"[Number(true)]` | `"b"` |
| `xs[Number("x")]` | `undefined`: the key is `"NaN"` |

It reads an own property as every access does. No prototype name is a number's
string, so nothing is refused at a converted key.

`a[Number(i)](x)` calls what it reads with `a` as the receiver, as `a[0](x)`
does.

## Unary Plus

A unary plus is a numeric index too:

```js
a[+x]
a?.[+x]
```

`+x` is a number or a throw, a `bigint` being what it throws on
([unary plus](../../operators/unary-plus/README.md)). The key keeps the
numeric-index wrapper every numeric key has, around the unary-plus operand: the
EDAG's `['.', a, ['Number', ['+', x]]]`. `+x` is not lowered as `Number(x)`, so
a `bigint` still throws.

## Evaluation

The base and the key are both evaluated, as in JavaScript, though not in a
promised order: where both fail, which fails first is no observation
([failure is one outcome](../../principles/README.md#failure-is-one-outcome)).

`a?.[Number(i)]` evaluates the key only where `a` is neither `null` nor
`undefined` ([optional chaining](../optional-chaining/README.md)).

## What Is Refused

Anything else in the brackets is a compilation error,
`computed key is not Number(...)`, at the token it begins with:

| Source | Write instead |
|--------|---------------|
| `a[i]`, a key whose type the compiler does not know | `entry(a, i)` ([reading an entry at run time](../entries/README.md)) |
| `a[-1]` | `a["-1"]` |
| `a[NaN]` | `a["NaN"]` |
| `a[(0)]`, `a[("x")]`, a grouped literal | `a[0]`, `a["x"]` |

A grouped conversion, `a[(Number(i))]`, is accepted.

## Examples

The example is `[20, "b", undefined]`.

## Reference

- ECMA-262: [Property accessors](https://tc39.es/ecma262/#sec-property-accessors)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Property_accessors#bracket_notation>
