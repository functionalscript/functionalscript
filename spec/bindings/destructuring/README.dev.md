## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `destructuring` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js), this page's example as a function of one number — nested object and array patterns with
object and array rest in a fixed parameter, beside a named rest parameter — with every output `fjs
compile` makes of it: the expression graph (EDAG), the Rust and the
WebAssembly that Rust builds to. Its Run button calls the default export
with `1` and `5`, as JavaScript and as WebAssembly, and shows what each call
returned or threw.

### What Is Refused

A name refused alone is refused in a pattern too: reserved, declared twice,
exported as `then`, or shadowing a capture ([constants](../constants/README.dev.md)).

Valid JavaScript, refused by design:

- **A key a built-in prototype gives a value,** `toString`, `constructor` or
  `__proto__`, is the compilation error the access is (`prohibited property
  name`), since JavaScript would read a function there and this language nothing.
- **A computed key beyond a constant:** `{ [k]: a }`, `{ [Number(i)]: a }` and a
  grouped literal, `{ [(3)]: a }` (`computed key in a binding pattern not
  supported`).
- **A name in a pattern as its own function:** `const { f } = { f: () => f };` is
  `const not found`.
- **A namespace under an array pattern, or a key it does not admit,** refused at
  the word (`reserved word`). A key it does not admit that is a prototype name,
  such as `toString`, is refused first, at the key (`prohibited property name`).
  Object rest cannot copy a namespace: `{ is, ...rest } = Object` is refused
  because the namespace is not a runtime value.
- **A module whose exports all bind no name**, such as `export const {} = o;`
  alone, is refused at its last `export` (`module exports nothing`), as one with
  no export is.

Errors in both languages:

- **A default that reads itself or a later binding,** including where an
  enclosing scope binds the same name. JavaScript throws a `ReferenceError` at
  run time; this compiler refuses it where it is written.
- **A parameter name repeated** across the list, `({ a }, a) => 1`, or against a
  body declaration.
- **A head of a parameter list that is no name and no pattern:** `(1) => 2`,
  `(a.b) => 1`, `((a)) => 1` (`malformed parameter list`, at its `(`). The head is
  read as a value, one symbol telling no list from a group before the `)`. A value
  inside the head's pattern is refused where it stands, as in a `const`.
- **A value in a binding position:** a literal, an access, a call, an operator, or
  a group, `[(a)]`, which JavaScript admits in an assignment and refuses in a
  binding (`invalid destructuring target`), at the token it begins with.
- **A trailing comma after a rest element** (`comma after rest element`), and a
  rest element that is not last.
- **A default on a rest element.**

The same comma that is an elision in a pattern is a hole in a value, which no
array of this language has, refused by design (`array hole`,
[arrays](../../values/arrays/README.md)).

### Links

A default's capture and declaration checks are described under
[defaults](../../todo/3125-default-parameters.md).

### Approval

`sergey-shandar` approved the original binding-pattern syntax and lowering
in [#2861](https://github.com/functionalscript/functionalscript/pull/2861#issuecomment-6152917345).
He explicitly approved array rest in the
[working session](https://chatgpt.com/c/6af4b740-b0c0-8191-8471-4aa5a50fa03a):
"implement rest destructing by lowering and use `slice`". This increment
covers existing binding-pattern positions.

He explicitly approved object rest after the entry-enumeration, filtering,
and reconstruction proposal in this
[working session](https://chatgpt.com/local/6af76317-5c08-8191-b451-685c94478033):
"update 3840 and then implement the rest object spread."
This covers object-rest bindings in the existing pattern positions. Computed
binding keys beyond literals and patterns under rest parameters remain
separate work: [computed binding keys](../../todo/computed-binding-keys.md) and
[rest parameter patterns](../../todo/rest-parameter-patterns.md).
