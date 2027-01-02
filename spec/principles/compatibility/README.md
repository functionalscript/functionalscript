# Compatibility with JavaScript

FunctionalScript is a subset of JavaScript. FunctionalScript compatibility
applies to the original source code, without preprocessing or transpilation.

## Guarantees

Every accepted FunctionalScript module is valid JavaScript ES module source,
including lexical restrictions and early errors: `node`, `deno`, `bun` or a
browser parses a `.f.js` file as it is.

FunctionalScript also guarantees that:

1. code that passes FunctionalScript validation/compilation has no side effects;
2. for the same admitted inputs and dependency environment, successful
   FunctionalScript and JavaScript executions have the same observable result,
   except for explicitly specified semantic exceptions. This includes later
   observations through exported functions, not just the initial module value.

There are two such exceptions: [function text](../function-text/README.md) and
[object identity](../identity/README.md).
[Differences from JavaScript](../differences/README.md) lists them together with
what JavaScript itself leaves to the engine.

## Observable Results

The observable result of a program is the serializable data it returns.
Differences in the representation of compiled code, such as function names or
source text, do not constitute a compatibility issue in themselves.
Compatibility is determined by the observable results of executing the same
program in a FunctionalScript VM and a JavaScript engine.

## Execution Profiles

Each execution profile specifies the ECMAScript environment and module
resolution rules. Semantic exceptions must explicitly identify the execution
profiles and operations they apply to, as well as their observable consequences.
Unsupported constructs may be rejected, and an accepted program may fail, but it
must never succeed with a result that differs from JavaScript's, except where
explicitly defined otherwise.

## Supported Constructs

Most JavaScript programs are not FunctionalScript. The language uses a whitelist
of complete semantic patterns rather than individual operations. An
otherwise-forbidden JavaScript construct may be allowed as part of a recognized
pattern that lowers to a FunctionalScript primitive, such as the bracketed
[`__proto__` key](../../values/objects/README.md#the-__proto__-key).

Pattern recognition must respect JavaScript's syntax, statement boundaries,
expression structure, and binding relationships.

If FunctionalScript cannot support a JavaScript construct without changing its
semantics, the compiler must reject it, unless an explicitly specified semantic
exception permits the difference. A rejected construct that is valid JavaScript
is rejected either by design or because it is not supported yet.

## Reference

- ECMA-262: [ECMAScript language: source code](https://tc39.es/ecma262/#sec-ecmascript-language-source-code)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar>
