# The Anchoring Rule

```js
const c = null.x;
export default 1 + c;
```

The anchoring rule says which computations a module or a body holds. It is
best read as a subtraction.

## The Rule

1. Every `const` and every import starts as an operand of a comma, in source
   order, with the result last.
2. Each operand is deleted that a later operand is guaranteed to evaluate
   through eager edges alone.

An **eager edge** is one of:

- a container's item;
- an access's base;
- a call's callee and its arguments;
- a prefix's operand;
- both operands of an eager binary operator, and the left one of a lazy one;
- a conditional's condition;
- a comma's operand ([comma](../comma/README.md)).

A **lazy edge** never deletes: the right operand of `&&`, `||` or `??`, or a
conditional's arm ([lazy operators](../lazy/README.md)).

A function body is not lazy for this purpose, since constructing the function
evaluates its frame.

## Deleted and Kept

The example above deletes `c`, the `+` evaluating it. Where the right operand
is lazy, `c` is kept:

```js
const c = null.x;
export default 1 && c;
```

Likewise `c` is kept here, and the module throws at load as JavaScript does:

```js
const c = null.x;
export default [a && c, b && c];
```

Its anchored form is `[',', [c, ['[]', [['?:', a, c, a], ['?:', b, c, b]]]]]`, where `[c, a && c]` deletes `c`, the array evaluating it first.

## One Level Down

The rule holds one level down too: an operand another unreached operand reaches
only lazily is not deleted for it.

```js
const d = null.x;
const c = a && d;
export default b && c;
```

Both `d` and `c` are kept, since evaluating `a && d` as a root establishes `d`
no more than `b && c` established `c`.

## Examples

The first example throws at load, as the `+` evaluates `c`, which is `null.x`.

## Reference

- ECMA-262: [Evaluation order of expressions](https://tc39.es/ecma262/#sec-ecmascript-language-expressions)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Operator_precedence#evaluation_order>
