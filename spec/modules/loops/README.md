# Module-Level Loops

[Loops](../../control-flow/loops/README.md) can execute during module
initialization, including before or between named exports. Each exported constant
retains the value established when it was declared:

```js
let value = 0;
export const before = value;
while (value < 3) {
    value = value + 1;
}
export const after = value;
export default [before, after];
```

This exports `before` as `0`, `after` as `3`, and the default as `[0, 3]`.

- Loop-local declarations remain local.
- Module bindings follow the [variable](../../bindings/variables/README.md) and
  [capture](../../bindings/variables/README.md#captures) rules. An assignment
  counts even in a loop that never runs, so a function cannot capture `v` here:

  ```js
  let v = 0;
  while (false) { v = 1 }
  export default () => v;   // error: `v` is reassigned
  ```

- A failed initializer, condition or body fails module loading; following
  declarations and exports do not run.
- The default export or terminal throw still ends the module.

An initializer runs at its declaration even if only a later export reads its
value, and it cannot be deferred past a loop that never finishes. Likewise, an
earlier loop executes before a later initializer or loop condition can fail,
regardless of the order in which exports read their results.

## Reference

- ECMA-262: [Iteration Statements](https://tc39.es/ecma262/#sec-iteration-statements)
