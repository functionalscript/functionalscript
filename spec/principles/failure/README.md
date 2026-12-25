# Failure Is One Outcome

All execution failures are one indistinguishable semantic outcome:

```text
throw A ≡ throw B ≡ memory failure ≡ time failure
```

`throw value;` is the statement that reaches this outcome on purpose
([functions](../../functions/README.md)); an operation that fails, `null.x` or `1n / 0n`,
reaches it by accident, and the two are not distinguished.
Error types, messages, stacks, source positions, the first failing operation
and the work performed before failure are not language-level observations.
Operational diagnostics may report a cause, but cannot become program values
that distinguish failures. Syntax rejection remains a compiler property:
accepting invalid JavaScript is not excused by failure equivalence.

```js
const a = null.x;
const b = undefined.y;
export default [b, a];
```

A graph traversal may encounter `b`'s failure first, where JavaScript
encounters `a`'s: both are the one failure outcome, and no source-order
barrier is needed to keep the first.

The same holds inside a function, between statements:

```js
const f = (s, a) => {
    let t = s.i;
    for (const x of a) { t = t + x; }
    return t;
};
export default f(null, 5);
```

JavaScript fails at `s.i` first, reading a property of `null`. The compiled
loop may check that `a` can be iterated before it reads `s.i`, and so fail
because `5` is not iterable. Both are the one failure outcome.

This deliberately allows reordering failing EDAG computations to fail earlier.
Do not impose source-order barriers, identical evaluation counts or identical
resource thresholds merely to preserve failure behavior. Preserve successful
paths: failure equivalence does not authorize executing an otherwise skipped
failure on such a path or inventing a successful value by deleting a required
failure. Different executors may exhaust different memory or time limits; a
more efficient one may finish where another stops. A stopped run is a failure,
not a guessed result.

When we implement features of FunctionalScript, the first priority is a
simplification of the VM, subject to these requirements
([compatibility](../compatibility/README.md)).

