# Where a Comma Is Written

```js
export default [(1, 2), 1 + (3, 2)];
```

The comma is written in parentheses, the one place it can be told from every
other comma. An argument list, an array's items and an object's entries are
lists, as in JavaScript:

| Source | Reading |
|--------|---------|
| `f(a, b)` | a call with two arguments |
| `[a, b]` | an array of two items |
| `(a, b)` | the comma |

## A Group

A group, `(a, b)`, may stand wherever a value may, and takes steps and operators
as a group does ([grouping](../../grouping/README.md)):

| Expression | Result |
|------------|--------|
| `(a, b).x` | reads `x` of `b` |
| `1 + (a, 2)` | `3` |

## Only Values Inside

Inside the parentheses the operands are values, so a comma never holds what only
a parameter list may. Each of these is refused:

| Source | Refused at |
|--------|------------|
| `(a, b = 1)` | the `=` |
| `(a, ...b)` | the `...` |
| `(a, b,)` | the `)` |

## Commas Without Parentheses

The comma JavaScript reads with no parentheses of its own is refused at the
comma:

```js
return a, b       // in a block
throw a, b        // in a block
if (a, b)         // a condition; also while and switch
`${a, b}`         // a substitution
x[a, b]           // a computed key
```

The parentheses are the spelling there too: `if ((a, b))`.

## A Parameter List

A list in parentheses followed by `=>` is a function's parameters, as in
JavaScript. The two agree up to the `)`, and what follows it decides:

```js
(a, b) => a + b    // the function
(a, b)             // the comma
```

Each parameter is then a binding target
([parameters](../../../functions/parameters/README.md)), and `(a, b + 1) => 1`
is refused at the `b`.

## Examples

Called with no arguments the example returns `[2, 3]`.

## Reference

- ECMA-262: [Comma operator](https://tc39.es/ecma262/#sec-comma-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Comma_operator>
