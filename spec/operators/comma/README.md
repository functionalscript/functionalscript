# Comma

```js
const assert = (...a) => a[0] ? undefined : (() => { throw a[1]; })();
export default (...a) => (assert(a[0] >= 0, "negative"), a[0] + 2);
```

`(a, b)` establishes `a`, then `b`, and is the value of `b`, `a`'s value
discarded, as in JavaScript. Any number of operands may be written: `(a, b, c)`
is `c` with `a` and `b` established.

## The Assertion Form

In a pure language the one thing a discarded operand can do is fail, which makes
the comma the assertion form:

```js
(assert(a >= 0), a + 2)
```

This is `a + 2` where the assertion holds, and the assertion's failure where it
does not.

Asserts express internal contract breaches, not input validation. Untrusted
input is validated with values, a `Result` or a `Nullable`, since a program
that throws on its input can be crashed by whoever supplies it.

## More About the Comma

- [Where a comma is written](placement/README.md): parentheses, lists, and the
  commas that are refused.
- [The detached call](detached-call/README.md): `(0, o.f)(a)`, the one operator
  that detaches a receiver.
- [Discarded operands](discarded-operands/README.md): what the comma does to the
  graph and what the writer prints.

## Examples

Called with `1` the example returns `3`; called with `-1` it throws `"negative"`.

## Reference

- ECMA-262: [Comma operator](https://tc39.es/ecma262/#sec-comma-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Comma_operator>
