# Module Statements

```js
import base from "./base.f.js";
const extra = { "debug": true };
export default [base, extra];
```

| Statement | Form | Rules |
|-----------|------|-------|
| default import | `import name from "./path";` | [importing](../imports/README.md) |
| named imports | `import { name, other as local, } from "./path";` | [importing](../imports/README.md) |
| empty import | `import {} from "./path";` | [importing](../imports/README.md) |
| combined imports | `import value, { name } from "./path";` | [importing](../imports/README.md) |
| JSON import | `import name from "./path.json" with { type: "json" };` | [importing](../imports/README.md) |
| constant | `const name = expression;` | [constants](../../bindings/constants/README.md) |
| destructuring | `const [a, b] = expression;`, `let { a } = expression;` | [destructuring](../../bindings/destructuring/README.md) |
| variable | `let name = expression;` or `let name;` (initially `undefined`) | [variables](../../bindings/variables/README.md) |
| assignment | `name = expression;` | [variables](../../bindings/variables/README.md) |
| compound assignment | `name += expression;` and the other compound operators | [variables](../../bindings/variables/README.md) |
| call statement | `name(expression);` or `object.method(expression);` | [call statements](../../functions/call-statements/README.md) |
| loop | `while (condition) { statements }`, `do…while`, `for` and `for…of` | [module-level loops](../loops/README.md) |
| block | `{ statements }` |  |
| named export | `export const name = expression;` | [exporting](../exports/README.md) |
| default export | `export default expression;`, the last statement | [exporting](../exports/README.md) |
| throw | `throw expression;`, the last statement when at the top level | [a module that ends in `throw`](../module-function/README.md#a-module-that-ends-in-throw) |

## Reference

- ECMA-262: [Modules](https://tc39.es/ecma262/#sec-modules)
