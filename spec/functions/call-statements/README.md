# Call Statements

```js
const assert = (...a) => a[0] ? undefined : (() => { throw a[1]; })();
const at = (a, i) => {
    assert(i < a.length, "out of range");
    return a.at(i);
};
export default at([1, 2, 3], 2);
```

A call written as a statement, `f(x);`, is evaluated where it stands and its value
discarded, as in JavaScript. In a pure language the one thing a discarded call can
do is fail, which makes the statement the assertion form:
`assert(i < a.length, "out of range");` is nothing where the assertion holds, and
the assertion's failure where it does not.

## Where It Stands

It stands wherever a `const` does:

- at the module level, before the exports and among the exported `const`s;
- in a function's body;
- in a guard's block, a loop's block and a case's block.

It is ended as every statement is, by `;` or where JavaScript inserts one
([module structure](../../modules/README.md)).

## What It Calls

The value is any call:

| Call | Example |
|------|---------|
| of a name | `f(x);` |
| of a member | `o.f(x);` |
| guarded | `f?.(x);`, `o.f?.(x);` |
| a chain whose last step is a call | `o?.f(x).g(y);` |
| a call of a call | `f(x)(y);` |
| a static function's | `Object.is(a, b);` |
| led by an array | `[f][0](x);` |

A result meant to be used and forgotten, `xs.concat(ys);` written for
`return xs.concat(ys);`, compiles: the meaning is JavaScript's, and such a warning
is a linter's. ESLint's `no-unused-expressions`, exempting calls, does not give it
by default.

## It Is a `const` Nothing Can Read

`f(x);` is `const _ = f(x);`, where `_` is a name no statement can read. The two
are one AST, and the call is anchored as an unread `const` is, at the root of its
block ([the anchoring rule](../../operators/anchoring/README.md)).

- **In the EDAG** that is the `,` node, the graph the comma operator makes of a
  discarded operand ([comma](../../operators/comma/README.md)), so
  `f(x); return y;` and `return (f(x), y);` are one graph.
- **A guard's or a case's block** is a block root of its own, so
  `if (c) { assert(a); return 1; }` establishes `assert(a)` only where `c` is
  truthy, as JavaScript does ([bodies and guards](../../control-flow/guards/README.md)).
- **The FunctionalScript writer** spells the anchor as a `const` of its block, as
  it spells every anchor: `assert(a);` comes back as `const $1=assert($0);`.

## How a Statement Begins

A call statement begins with a name (an identifier, or `from` or `as`, the words
a statement may begin with where they are no keyword's) or with `[`.

A `[` on a new line continues the statement before it, as JavaScript reads it:

| Source | Reads as |
|--------|----------|
| `f()`, then `[0](x)` on the next line | one expression |
| `f();`, then `[0](x)` on the next line | two statements |

Where a value stands, the comma spells the detached call:
`const r = (0, o.f)(x);`.

## Assignments

An assignment, `x = value;`, is a statement of its own: it rebinds a `let`
variable ([variables](../../bindings/variables/README.md)).

## Examples

```js
const assert = (...a) => a[0] ? undefined : (() => { throw a[1]; })();
const at = (a, i) => {
    assert(i < a.length, "out of range");
    return a.at(i);
};
export default (...a) => at([1, 2, 3], a[0]);
```

Called with `2` it returns `3`; called with `5` it throws `"out of range"`.

## Reference

- ECMA-262: [Expression statement](https://tc39.es/ecma262/#sec-expression-statement)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/Expression_statement>
