# Grouping

```js
export default ([80, 443]).length;
```

A value may be written in parentheses, and it denotes that value: `(x)` is `x`,
exactly as in JavaScript. A group is a value like any other and takes a property
access or a call after its `)`.

A group holds one value, or the operands of a comma, `(a, b)`, which is an
operator of its own ([comma](../comma/README.md)) and the one that detaches a
receiver.

## Parentheses Leave Nothing Behind

Once admitted, parentheses leave no node of their own and no change to which
values a module shares. The one exception is the boundary an
[optional chain](../../property-access/optional-chaining/README.md) makes of
them: they end the region a `?.` opened.

Admission can still depend on source form, as it does for a literal bracket key
([property access](../../property-access/README.md)).

A group keeps what its value is:

- **A property reference.** `(o.m)(a)` is the method call `o.m(a)` is
  ([functions](../../functions/README.md)).
- **Sharing.** A `const` reached through a group is the one value it is reached
  without one.

## Parentheses Launder Nothing

A group is read as the same expression without it:

| Source | Is the same as |
|--------|----------------|
| `(1).x` | the access `1 .x` |
| `(1)(2)` | the call `1(2)` |
| `(o.toString)(1)` | the method call `o.toString(1)` |

So a key is judged by the call rule, not the read rule
([property access](../../property-access/README.md)):

```js
(a.push)(1)     // refused at the key, as a.push(1) is: a prohibited member function
(o.toString)    // a read, and stays refused
```

## Precedence and Associativity

What a group does change is how far an operator reaches. A group is one operand
of whatever operator stands around it, so it overrides precedence and
associativity as in JavaScript ([precedence](../precedence/README.md)):

```js
(1 + 2) * 3       // multiplies the sum
1 - (2 - 3)       // reverses the default association
(2 ** 3) ** 2     // reverses the default association
(a ? b : c) + 1   // adds to the chosen arm
(1 + 2) ** 2      // raises the sum
```

## Prefixes

A group bounds how far a prefix reaches too, since `-` binds looser than a step
([unary minus](../../values/numbers/README.md#negative-numbers)). JavaScript reads each the same way:

```js
(-1).x    // the access on the negation
-1 .x     // the negation of the access
```

A group is an operand of `-` as well, and the one way a function reaches the
prefix at all. Here as in JavaScript:

```js
-((...a) => 1)   // a value
-(...a) => 1     // a syntax error
```

## A Parameter List

A parenthesized parameter list, `(a, b) => …`, is told from a group and from a
comma by the arrow after `)`. Each parameter must be a binding target:

| Source | Reading |
|--------|---------|
| `(a + b)` | a group |
| `(a, b + 1)` | a comma |
| `(a + b) => 1` | refused |
| `(a, b + 1) => 1` | refused |

## Examples

```js
export default (...a) => [(a[0] + 2) * 3, a[0] + 2 * 3, ([80, 443]).length];
```

Called with `1` it returns `[9, 7, 2]`; called with `2`, `[12, 8, 2]`.

## Reference

- ECMA-262: [The grouping operator](https://tc39.es/ecma262/#sec-grouping-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Grouping>
