# Operators

```js
export default 1 + 2 * 3;
```

Beyond unary `-` ([supported value types](../values/README.md)), the language
has these operators. `==` and `!=` are not supported yet: the compiler refuses
them ([loose equality](loose-equality/README.md)).

| Family | Operators | Page |
|--------|-----------|------|
| Arithmetic | `+ - * / % **` | [operand conversions](conversions/README.md), [`bigint`](bigint/README.md) |
| Comparison | `=== !== > >= < <=` | [operand conversions](conversions/README.md) |
| Bitwise | `& \| ^ ~ << >> >>>` | [operand conversions](conversions/README.md), [`bigint`](bigint/README.md) |
| Unary plus | `+x` | [unary plus](unary-plus/README.md) |
| Lazy | `&& \|\| ??` and the conditional `?:` | [lazy operators](lazy/README.md) |
| Logical not and type tag | `!` and `typeof` | [`!` and `typeof`](not-typeof/README.md) |
| Instance check | `instanceof Array` | [`instanceof`](instanceof/README.md) |
| Entry check | `"k" in o`, with a literal key | [`in`](in/README.md) |
| Comma | `(a, b)`, in parentheses | [comma](comma/README.md) |

Each operator means what JavaScript's means and takes any value as an operand,
converted exactly as JavaScript converts it.

## Pages

Reading order:

- [Precedence and Associativity](./precedence/README.md)
- [Grouping](./grouping/README.md)
- [Operand Conversions](./conversions/README.md)
- [Unary Plus](./unary-plus/README.md)
- [Logical Not and `typeof`](./not-typeof/README.md)
- [Operators on `bigint`](./bigint/README.md)
- [Lazy Operators](./lazy/README.md)
- [The Anchoring Rule](./anchoring/README.md)
- [Functions as Operands](./function-operands/README.md)
- [Comma](./comma/README.md)
- [`instanceof`](./instanceof/README.md)
- [`in`](./in/README.md)
- [Operators in the Outputs](./output/README.md)

Refused by design, each page showing what `fjs compile` prints and what to write instead:

- [`in` With a Computed Key Is Refused](./in/computed-key/README.md)
- [`instanceof` Other Than `Array` Is Refused](./instanceof/other-classes/README.md)
- [Loose Equality Is Not Supported Yet](./loose-equality/README.md)
- [`this` Is Refused](./this/README.md)

## Examples

```js
export default (...a) => [a[0] + 2 * 3, 7 % a[0], 2 ** a[0], ~a[0], !a[0], typeof a[0], a[0] > 1 ? "big" : "small"];
```

Called with `1` it returns `[7, 0, 2, -2, false, "number", "small"]`; called with `2`, `[8, 1, 4, -3, false, "number", "big"]`.

## Reference

- ECMA-262: [ECMAScript language: expressions](https://tc39.es/ecma262/#sec-ecmascript-language-expressions)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators>
