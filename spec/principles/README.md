# Principles

**Compatibility with JavaScript.** FunctionalScript is a subset of JavaScript,
not a language that resembles it. Every accepted FunctionalScript module must
be valid JavaScript ES module source, including lexical restrictions and early
errors. Check the original text, not text repaired or stripped by a transpiler.
Nothing has to be preprocessed for `node`, `deno`, `bun`, or a browser to parse
a `.f.js` file: the file is already JavaScript.

Source inclusion and the following requirements hold at every development
stage and outrank everything else:

1. code that passes FunctionalScript validation/compilation has no side effects;
2. for the same admitted inputs and dependency environment, successful
   FunctionalScript and JavaScript executions have the same observable result,
   except for explicitly specified semantic exceptions. This includes later
   observations through exported functions, not just the initial module value.

The observable result of a program is the serializable data it returns.
Differences in the representation of compiled code, such as function names or
source text, do not constitute a compatibility issue in themselves.
Compatibility is determined by the observable results of executing the same
program in a FunctionalScript VM and a JavaScript engine.

Each execution profile specifies the ECMAScript environment and module
resolution rules. Semantic exceptions must explicitly identify the execution
profiles and operations they apply to, as well as their observable consequences.
Unsupported constructs may be rejected, and an accepted program may fail, but it
must never succeed with a result that differs from JavaScript's, except where
explicitly defined otherwise.

Compatibility is one-way: every FunctionalScript module is valid JavaScript, but
most JavaScript programs are not FunctionalScript. The language uses a whitelist
of complete semantic patterns rather than individual operations. An
otherwise-forbidden JavaScript construct may be allowed as part of a recognized
pattern that lowers to a FunctionalScript primitive, such as the bracketed
[`__proto__` key](../values/objects/README.md#the-__proto__-key).

Pattern recognition must respect JavaScript's syntax, statement boundaries,
expression structure, and binding relationships.

If FunctionalScript cannot support a JavaScript construct without changing its
semantics, the compiler must reject it, unless an explicitly specified semantic
exception permits the difference. A rejected construct that is valid JavaScript
is rejected either by design or because it is not supported yet.

## Pages

- [Function Text](./function-text/README.md): a semantic exception, the
  text of a function
- [Failure Is One Outcome](./failure/README.md): every failure is the same result
- [Operators and Functions](./operators-and-functions/README.md): which
  built-ins are values, and which check their arguments

## Reference

- ECMA-262: [ECMAScript language: source code](https://tc39.es/ecma262/#sec-ecmascript-language-source-code)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar>
