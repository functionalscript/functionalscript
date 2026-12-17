# Discarded Operands

```js
const a = [];
const b = a.x;
export default (b, a.length);
```

Every operand of a comma is an eager position, as a container's item is: a
`const` reached through any of them counts as reached for what a module or a
body anchors ([the anchoring rule](../../anchoring/README.md)).

## In the Graph

The comma makes no EDAG node where it stands. Its value is its last operand's
node.

Each discarded operand that is code is anchored by the comma at the nearest
block root: the module's, a function body's, or the lazy operand it stands in.
So `c && (assert(c), 1)` establishes the assertion only where `c` is truthy.

A discarded operand that is no code is dropped:

- a reference, a literal and a function compute nothing a later node reads;
- a `const` a reference names is anchored by its scope where nothing else
  reaches it;
- a discarded comma is its operands, each discarded in turn, so
  `((a.x, () => 1), 2)` drops the function as `(a.x, () => 1, 2)` does.

## Kept and Dropped

Here `b` is `a`'s node, so the comma is dropped:

```js
const a = [];
const b = a;
export default (b, a.length);
```

The graph is `['.', A, 'length']`, with no comma.

Here `b` is a node of its own that the result does not reach, so it is kept:

```js
const a = [];
const b = a.x;
export default (b, a.length);
```

The graph is `[',', [['.', A, 'x'], ['.', A, 'length']]]`.

## Order

The [failure contract](../../../principles/README.md#failure-is-one-outcome)
governs execution: each operand's success is established before the result is
revealed, in no promised order beyond that.

## The Writer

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

Called with no arguments the example returns `0`, the length of `a`.

## Reference

- ECMA-262: [Comma operator](https://tc39.es/ecma262/#sec-comma-operator)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Comma_operator>
