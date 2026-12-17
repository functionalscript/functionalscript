# Functions

```js
export default (...args) => [args, args[0]];
```

The same function, written with a block body:

```js
export default (...args) => { return [args, args[0]]; };
```

A function that takes no arguments, its parameter list empty:

```js
export default () => 6;
```

A function is an arrow with zero or more fixed named parameters and an
optional final rest parameter. Its body is an expression or a block:

```js
export default (a, b, c, ...x) => [a, b, c, x];
```

Bare `a => a`, `(a) => a`, and a fixed list with a trailing comma are also
accepted. No parameter or comma may follow rest. A fixed parameter takes a
pattern, `({ a }, [b]) => [a, b]`, as a `const` does
([destructuring](../bindings/destructuring/README.md)), and a default, `(a, b = a) => [a, b]`
(below); the rest parameter takes neither. A newline before `=>` is
refused.

A block may also end in a literal `while (true)` with no reachable break
targeting that loop ([terminal unconditional loops](../control-flow/loops/README.md#a-terminal-unconditional-loop)).
Returning paths still return explicitly; other paths throw or continue
indefinitely, so the function cannot silently fall through and answer
`undefined`.

## Pages

- [Parameters](./parameters/README.md)
- [Captures and Self Recursion](./captures/README.md)
- [Names and Identity](./names-and-identity/README.md)
- [Calls](./calls/README.md)
- [Call Statements](./call-statements/README.md)
- [Function Outputs](./function-outputs/README.md)
- [Function Fallthrough](./body-end/README.md)
- [Unreachable Statements](./unreachable/README.md)

Refused by design, each page showing what `fjs compile` prints and what to write instead:

- [An Expression Statement That Is No Call Is Refused](./call-statements/expression-statements/README.md)
- [More Than 16 Fixed Parameters Are Refused](./parameters/limit/README.md)

## Examples

```js
export default (...args) => [args.length, args[0] * 10];
```

Called with `1` it returns `[1, 10]`; called with `2`, `[1, 20]`.

## Reference

- ECMA-262: [Function definitions](https://tc39.es/ecma262/#sec-function-definitions), [Arrow function definitions](https://tc39.es/ecma262/#sec-arrow-function-definitions)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/Arrow_functions>
