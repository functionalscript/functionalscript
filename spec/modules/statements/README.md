# Module Statements

```js
import base from "./base.f.js";
const extra = { "debug": true };
export default [base, extra];
```

| Statement | Form |
|-----------|------|
| default import | `import name from "./path";` |
| named imports | `import { name, other as local, } from "./path";` |
| combined imports | `import value, { name } from "./path";` |
| JSON import | `import name from "./path.json" with { type: "json" };` |
| constant | `const name = expression;` |
| variable | `let name = expression;` or `let name;` (initially `undefined`) |
| assignment | `name = expression;` |
| call statement | `name(expression);` |
| loop | `while (condition) { statements }` |
| named export | `export const name = expression;` |
| default export | `export default expression;` |
| throw | `throw expression;` |

A statement begins with `import`, `const`, `let`, `while`, `export` or `throw`, or
with the name of an assignment or a call statement. Assignments and call
statements stand wherever a `const` does
([variables](../../bindings/variables/README.md),
[call statements](../../functions/call-statements/README.md)). More forms land as
the language grows.

## Reference

- ECMA-262: [Modules](https://tc39.es/ecma262/#sec-modules)
