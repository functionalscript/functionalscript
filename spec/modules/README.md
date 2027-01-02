# Module Structure

```js
import base from "./base.f.js";    // imports first

const extra = { "debug": true };   // then the other statements

export default [base, extra];      // optional, at most one, last
```

A FunctionalScript module is a sequence of [statements](./statements/README.md).
Imports must appear first, followed by the other module statements, named exports
included. A default export, if present, must be the last statement. A module has
at least one export, unless it ends with a `throw` statement instead.

The compiler models a module as a [function of its imports](./module-function/README.md).

## Pages

- [Module Statements](./statements/README.md)
- [Semicolons and Spacing](./semicolons/README.md)
- [Exporting a Value](./exports/README.md)
- [Importing Other Modules](./imports/README.md)
- [Module-Level Loops](./loops/README.md)
- [A Module Is a Function](./module-function/README.md)

## Reference

- ECMA-262: [Modules](https://tc39.es/ecma262/#sec-modules)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/export>
