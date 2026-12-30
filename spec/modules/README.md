# Module Structure

```js
import base from "./base.f.js";    // imports first

const extra = { "debug": true };   // then the other statements

export default [base, extra];      // optional, at most one, last
```

A module is a sequence of [statements](./statements/README.md): imports first, then
constants, variables, loops and the rest, then an optional default export. The
compiler reads it as one function of its imports.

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
