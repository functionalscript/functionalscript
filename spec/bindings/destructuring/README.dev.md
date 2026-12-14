## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `destructuring` in [`module.f.js`](../module.f.js),
each with its real output. The demo on this page runs [`sample.f.js`](./sample.f.js).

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
