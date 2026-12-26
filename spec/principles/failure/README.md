# Failure Semantics

All execution failures are semantically equivalent, regardless of whether they
result from an explicit `throw`, an invalid operation, or resource exhaustion.

## Failure Equivalence

```text
throw A ≡ throw B ≡ memory failure ≡ time failure
```

A `throw value;` statement ([functions](../../functions/README.md)), an invalid
operation such as `null.x` or `1n / 0n`, and running out of memory or time all
end a run the same way. A program cannot tell one failure from another.

Failure equivalence applies only when a program runs. A module that is not
valid JavaScript is still rejected when it is compiled.

## Error Diagnostics

Error types, messages, stacks, source positions, the first failing operation
and the work done before the failure are not part of a program's result. A tool
may report the cause of a failure, but a program cannot read it as a value.

## Evaluation Order

The compiler may change the order of computations. So a program with two
failures may fail at a different one than JavaScript does:

```js
const a = null.x;
const b = undefined.y;
export default [b, a];
```

JavaScript fails at `a` first; a FunctionalScript VM may fail at `b` first.
Both are the same failure.

The same holds inside a function, between statements:

```js
const f = (s, a) => {
    let t = s.i;
    for (const x of a) { t = t + x; }
    return t;
};
export default f(null, 5);
```

JavaScript fails at `s.i`, reading a property of `null`. The compiled loop may
first check that `a` can be iterated, and so fail because `5` is not iterable.
Both are the same failure.

Reordering never changes whether a program fails:

- a failure the program requires is never skipped, so no successful result is
  invented;
- a computation on a branch the program does not take is never run, so no
  failure is added.

## Resource Limits

Different executors may have different memory and time limits: a more efficient
one may finish where another stops. A stopped run is a failure, not a guessed
result.
