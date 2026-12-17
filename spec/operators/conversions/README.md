# Operand Conversions

```js
export default ["5" - 2, "a" + 1, "10" < "9", "10" < 9];
```

Each operator means what JavaScript's means and takes any value as an operand,
converted exactly as JavaScript converts it, save a function's string, which
the
[function-source representation exception](../../principles/README.md#function-source-representation-exception)
governs.

## Arithmetic and Bitwise Operators

They convert each operand to a number, a `bigint` staying one
([bigint](../bigint/README.md)).

| Expression | Result |
|------------|--------|
| `"5" - 2` | `3` |
| `true + true` | `2` |
| `null + 1` | `1` |
| `undefined + 1` | `NaN` |
| `[1, 2] * 1` | `NaN` |

## `+` Concatenates a String

`+` alone concatenates instead, when either operand, made primitive, is a
string.

| Expression | Result |
|------------|--------|
| `"a" + 1` | `"a1"` |
| `1 + "2"` | `"12"` |
| `"x" + null` | `"xnull"` |

Left associativity decides the rest:

| Expression | Result |
|------------|--------|
| `1 + 2 + "3"` | `"33"` |
| `"1" + 2 + 3` | `"123"` |

### Making an Operand Primitive

An array or an object is made primitive as JavaScript's `ToPrimitive` makes it:

- An array is its elements joined by `,`, `null` and `undefined` as empty
  strings.
- An object is `"[object Object]"` unless it owns a `valueOf` or a `toString`,
  which is called as JavaScript calls it.

| Expression | Result |
|------------|--------|
| `[1] + [2]` | `"12"` |
| `[1, [2, 3]] + ""` | `"1,2,3"` |

## Comparison

`< <= > >=` compare by UTF-16 code unit when both operands, made primitive, are
strings, and numerically otherwise. `===` and `!==` convert nothing.

| Expression | Result |
|------------|--------|
| `"10" < "9"` | `true` |
| `"10" < 9` | `false` |
| `null >= 0` | `true` |
| `undefined < 1` | `false` |

## Examples

Called with no arguments the example returns `[3, "a1", true, false]`.

## Reference

- ECMA-262: [Type conversion](https://tc39.es/ecma262/#sec-type-conversion)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Data_structures#type_coercion>
