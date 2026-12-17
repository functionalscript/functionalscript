# Functions as Operands

```js
export default 1 * ((...a) => 2);
```

Unparenthesized, a function is no operand of an operator, the conditional's
condition included. `(...a) => body` reads everything to its right as `body`,
exactly as in JavaScript.

| Source | Reading |
|--------|---------|
| `1 * (...a) => 2` | refused: `1 * (...a)` runs out of value to read |
| `(...a) => 1 ? 2 : 3` | one function whose body is the conditional |

## A Group Makes It an Operand

A group makes a function an operand, the same way it does for `-`:

```js
1 * ((...a) => 2)   // NaN, however little multiplying by a function is worth
```

## The Conditional's Arms

The conditional's arms are the exception: each is a whole value, as in
JavaScript, so a function stands in either bare, its body ending where `:`
cannot continue it.

```js
1 ? () => 2 : 3          // the function, then the else arm
0 ? 2 : () => 3 ? 4 : 5  // 0 ? 2 : () => (3 ? 4 : 5)
```

## Examples

Called with no arguments the example returns `NaN`.

## Reference

- ECMA-262: [Arrow function definitions](https://tc39.es/ecma262/#sec-arrow-function-definitions)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/Arrow_functions>
