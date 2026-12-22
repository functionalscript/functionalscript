# Module-Level Loops

A plain [`while` loop](../../control-flow/loops/README.md) runs at its written
position during module initialization. It can stand before or between named
exports. Each exported constant keeps the value established by its declaration:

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
- The ordinary variable and capture rules apply to module bindings, including
  writes in unreachable loops.
- A failed initializer, condition or body fails module loading; following
  declarations and exports do not run.
- Imports keep their loading rules.
- The default export or terminal throw still ends the module.

An initializer runs at its declaration even if only a later export reads its
value, and it cannot be deferred past a loop that never finishes. Likewise, an
earlier loop executes before a later initializer or loop condition can fail,
regardless of the order in which exports read their results.

## Reference

- ECMA-262: [The `while` Statement](https://tc39.es/ecma262/#sec-while-statement)
