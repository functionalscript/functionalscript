# Constant Keys

```js
const a = [10, 20];
export default [a[1], a["1"], a[1.0], a["01"]];
```

A constant key is one of:

- an [identifier](../../lexical/identifiers/README.md) after `.`: `a.k`;
- a directly written string literal in brackets: `a["k"]`;
- a directly written unsigned numeric literal in brackets: `a[0]`.

`0` and `"0"` name the same element, as in JavaScript.

## A Numeric Literal

A numeric literal names the string JavaScript's `String` gives its number, which
is the number's normalized DataJS spelling.

| Source | Is the key |
|--------|------------|
| `a[1.0]`, `a[1e0]`, `a[0.1e1]` | `a["1"]` |
| `o[1e21]` | `o["1e+21"]` |
| `o[1e-7]` | `o["1e-7"]` |
| `o[1e400]` | `o["Infinity"]`: the literal overflows |

The FunctionalScript (`.js`) output refuses to write `o["Infinity"]` from a
number, with `a number key no literal reads back`.

## A String Literal

A string in brackets is the key unchanged. So these name no element and are
`undefined`, as in JavaScript:

```js
a["01"]
a["1.0"]
```

## A Group Is Not a Constant Key

A grouped literal key is refused: `a[(0)]` and `a[("x")]`. Write the literal
without the parentheses.

## Examples

The example is `[20, 20, 20, undefined]`.

## Reference

- ECMA-262: [Property accessors](https://tc39.es/ecma262/#sec-property-accessors)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Property_accessors#bracket_notation>
