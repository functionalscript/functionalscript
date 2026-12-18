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

## Where a Comma Is Written

The comma is written in parentheses, the one place it can be told from every
other comma. An argument list, an array's items and an object's entries are
lists, as in JavaScript:

| Source | Reading |
|--------|---------|
| `f(a, b)` | a call with two arguments |
| `[a, b]` | an array of two items |
| `(a, b)` | the comma |

A group, `(a, b)`, may stand wherever a value may, and takes steps and operators
as a group does ([grouping](../grouping/README.md)):

| Expression | Result |
|------------|--------|
| `(a, b).x` | reads `x` of `b` |
| `1 + (a, 2)` | `3` |

### Only Values Inside

Inside the parentheses the operands are values, so a comma never holds what only
a parameter list may. Each of these is refused:

| Source | Refused at |
|--------|------------|
| `(a, b = 1)` | the `=` |
| `(a, ...b)` | the `...` |
| `(a, b,)` | the `)` |

### Commas Without Parentheses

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

### A Parameter List

A list in parentheses followed by `=>` is a function's parameters, as in
JavaScript. The two agree up to the `)`, and what follows it decides:

```js
(a, b) => a + b    // the function
(a, b)             // the comma
```

Each parameter is then a binding target
([parameters](../../functions/parameters/README.md)), and `(a, b + 1) => 1` is
refused at the `b`.

## The Detached Call

The comma is the one operator that detaches a receiver.

| Source | Reading |
|--------|---------|
| `(o.m)(a)` | the same as the method call `o.m(a)` ([grouping](../grouping/README.md)) |
| `(0, o.m)(a)` | reads `o.m` and calls the function it holds as a plain one |

That is JavaScript's detached call. A function of this language uses no `this`,
so it answers the detached call as it answers the method call.

The read is a read: `(0, a.at)(0)` reads a built-in prototype's member, and is
refused at the key as `a.at` alone is
([property access](../../property-access/README.md)), where JavaScript would
throw.

## Discarded Operands

Every operand is an eager position, as a container's item is: a `const` reached
through any of them counts as reached for what a module or a body anchors
([the anchoring rule](../anchoring/README.md)).

The comma makes no EDAG node where it stands. Its value is its last operand's
node. Each discarded operand that is code is anchored by the comma at the
nearest block root: the module's, a function body's, or the lazy operand it
stands in. So `c && (assert(c), 1)` establishes the assertion only where `c` is
truthy.

A discarded operand that is no code is dropped:

- a reference, a literal and a function compute nothing a later node reads;
- a `const` a reference names is anchored by its scope where nothing else
  reaches it;
- a discarded comma is its operands, each discarded in turn, so
  `((a.x, () => 1), 2)` drops the function as `(a.x, () => 1, 2)` does.

Here `b` is `a`'s node, so the comma is dropped, and the graph is
`['.', A, 'length']`:

```js
const a = [];
const b = a;
export default (b, a.length);
```

Here `b` is a node of its own that the result does not reach, so it is kept, and
the graph is `[',', [['.', A, 'x'], ['.', A, 'length']]]`:

```js
const a = [];
const b = a.x;
export default (b, a.length);
```

The [failure contract](../../principles/README.md#failure-is-one-outcome)
governs execution: each operand's success is established before the result is
revealed, in no promised order beyond that.

### The Writer

The FunctionalScript writer, the `.js` output, spells a discarded operand as the
`const` of the block it is anchored in, the form it writes every anchor in:

```js
export default (...a) => (a.x, a.y);
```

comes back as:

```js
export default (...$0)=>{const $1=$0.x;return $0.y;};
```

and `(0, o.f)()` as the read of `o.f` into a `const` and the call of that. Read
back, that text is the graph it was written from.

## Examples

Called with `1` the example returns `3`; called with `-1` it throws `"negative"`.

## Reference

- ECMA-262: [Comma operator](https://tc39.es/ecma262/#sec-comma-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Comma_operator>
