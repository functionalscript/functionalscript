# Principles

This section defines the fundamental principles of FunctionalScript. These
principles take precedence over all other rules in this specification.

## Pages

- [Compatibility with JavaScript](./compatibility/README.md): every module is
  JavaScript, has no side effects, and gives JavaScript's result
- [Function Text](./function-text/README.md): a semantic exception, the
  text of a function
- [Object Identity](./identity/README.md): a semantic exception, when two equal
  values are one object
- [Differences from JavaScript](./differences/README.md): every difference in
  one list, with the page that states each rule
- [Values and the Host](./host-values/README.md): what a JavaScript program may do
  with a module's values
- [Failure Semantics](./failure/README.md): every failure is the same result
- [Operators and Functions](./operators-and-functions/README.md): which
  built-ins are values, and which check their arguments

## Reference

- ECMA-262: [ECMAScript language: source code](https://tc39.es/ecma262/#sec-ecmascript-language-source-code); see each page.
