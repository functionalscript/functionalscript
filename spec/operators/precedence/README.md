# Precedence and Associativity

```js
export default [1 << 2 + 3, 2 ** 3 ** 2, 1 ? 2 : 3 ? 4 : 5];
```

Precedence and associativity follow JavaScript's own. A group overrides both
([grouping](../grouping/README.md)).

## Levels

From the tightest to the loosest:

| Level | Operators | Associativity |
|:-----:|-----------|---------------|
| 1 | prefixes `+` `-` `~` `!` `typeof` | |
| 2 | `**` | right |
| 3 | `*` `/` `%` | left |
| 4 | `+` `-` | left |
| 5 | shifts `<<` `>>` `>>>` | left |
| 6 | `<` `<=` `>` `>=` `instanceof` | left |
| 7 | `===` `!==` (and `==` `!=`, not supported yet) | left |
| 8 | `&` | left |
| 9 | `^` | left |
| 10 | `\|` | left |
| 11 | `&&` | left |
| 12 | `\|\|`, and `??` as a chain of its own at the same level | left |
| 13 | conditional `?:` | right |
| 14 | comma, in its parentheses ([comma](../comma/README.md)) | |

The shifts sit between arithmetic and comparison, unlike `& ^ |`:

```js
1 << 2 + 3   // 1 << (2 + 3)
1 << 2 < 5   // (1 << 2) < 5
```

## Associativity

`**` is right-associative and the conditional nests to the right. Every other
operator here is left-associative.

```js
2 ** 3 ** 2          // 2 ** (3 ** 2)
a ? b : c ? d : e    // a ? b : (c ? d : e)
```

## Repeated Prefixes

Prefixes nest. A negation of a negation needs a space or a group, since `--` is
the decrement operator ([negative numbers](../../values/numbers/README.md#negative-numbers)),
but `~` and `!` have no two-character token, in JavaScript or here:

```js
~~1   // two bitwise nots, the same as ~ ~1
!!1   // two logical nots
```

## A Prefix Before `**` Is Refused

A prefix immediately before `**` is refused, matching JavaScript exactly. It is
a syntax error here as there, at any depth of prefix nesting:

```js
-2 ** 2
~2 ** 2
!2 ** 2
typeof 2 ** 2
```

Parentheses are the only way to write either reading:

```js
(-2) ** 2     // raises the negation
-(2 ** 2)     // negates the power
```

Immediately after `**` a prefix needs no parentheses, since JavaScript reads
the right operand of `**` as another power or a `UnaryExpression`:

```js
2 ** -2    // 2 ** (-2)
2 ** ~2    // 2 ** (~2)
```

The refusal holds inside that operand too, so `2 ** -2 ** 2` is a syntax error
in both languages, as its right side `-2 ** 2` is.

## `??` Does Not Mix With `&&` and `||`

`??` mixes with `&&` and `||` only under parentheses, as in JavaScript. These
are syntax errors in both languages:

```js
a ?? b || c
a && b ?? c
```

`(a ?? b) || c` is the one spelling of that reading.

## Examples

The example is `[32, 512, 2]`.

## Reference

- ECMA-262: [ECMAScript language: expressions](https://tc39.es/ecma262/#sec-ecmascript-language-expressions)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Operator_precedence>
