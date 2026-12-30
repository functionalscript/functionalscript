# Function Outputs

```js
const f = (a, b) => a + b;
export default [f.length];
```

A function is written by the code and graph outputs ([output](../../command-line/output/README.md)):

| Output | A function in the selected result |
|--------|-----------------------------------|
| FunctionalScript | written |
| EDAG | written |
| Rust | written |
| JSON, DataJS | none: these formats have no function value |

A function used only during initialization, or exported under an unselected name,
does not block data output: `const f = (a, b) => 1; export default [f.length];`
writes `[2]` as JSON.

## Examples

```js
const f = (a, b) => a + b;
export default (...a) => [f.length, f(a[0], 1)];
```

Called with `0` it returns `[2, 1]`; called with `2`, `[2, 3]`.

## Reference

- ECMA-262: [Function objects](https://tc39.es/ecma262/#sec-function-objects)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions>
