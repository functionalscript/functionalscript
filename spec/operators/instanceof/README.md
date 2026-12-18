# `instanceof`

```js
export default (...a) => a[0] instanceof Array;
```

`x instanceof Array` is `true` when `x` is an array, and `false` of every other
value. It never throws and converts nothing.

| Expression | Result |
|------------|--------|
| `[1] instanceof Array` | `true` |
| `null instanceof Array`, `undefined instanceof Array` | `false` |
| a primitive, an object or a function `instanceof Array` | `false` |

## Only `Array`

It is the one `instanceof` the language has. The right operand must be the word
`Array`, bare or in parentheses, since a group vanishes:

```js
a instanceof Array     // accepted
a instanceof (Array)   // the same: a instanceof Array
```

Any other right operand, such as `Map`, an access, a literal or a function, is
refused at the operator.

`Object` and `Function` are not admitted and never will be. Write these
instead:

| Instead of | Write |
|------------|-------|
| `x instanceof Object` | `typeof x === "object"` |
| `x instanceof Function` | `typeof x === "function"` |

If more types are added, such as `Set` or `RegExp`, each is one more name on the
right, once the language can build one.

## Precedence

`instanceof` is a relational operator, on one level with `< <= > >=`, and
left-associative as they are ([precedence](../precedence/README.md)):

```js
a instanceof Array === b   // (a instanceof Array) === b
a < b instanceof Array     // (a < b) instanceof Array
!a instanceof Array        // (!a) instanceof Array
```

The last is JavaScript's own trap, kept rather than repaired.
`!(a instanceof Array)` is the negation.

## Reserved Words

`instanceof` is a reserved word, as `typeof` is: it names no `const` and no
parameter, while `{ instanceof: 1 }` and `a.instanceof` are a key and a
property name as in JavaScript.

`Array` is a reserved word too ([numbers](../../values/numbers/README.md)), so
no scope binds it and the operator always means the global. That holds before
and after any `const`, where JavaScript would read a later `const Array` as a
binding in its temporal dead zone and throw.

## Outputs

- **EDAG**: the node is `['instanceof', exp, 'Array']`. The constructor is a
  *name* from a closed list, not an operand, since no global is a value there.
- **FunctionalScript writer**: spaces around the word, `a instanceof Array`.

## Examples

```js
export default (...a) => [[a[0]], a[0]][Number(a[0])] instanceof Array;
```

Called with `0` it returns `true`; called with `1`, `false`.

## Reference

- ECMA-262: [InstanceofOperator](https://tc39.es/ecma262/#sec-instanceofoperator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/instanceof>
