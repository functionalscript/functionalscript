## Compile without reading runtime files

**Priority:** P3
**Status:** open

### Problem

A shipped compiler should be able to read just the input module and its
transitive imports to produce an output. Today `fjs compile` also uses
`packageRuntime(packageRoot)` to read and interpret the common runtime from
the package tree. Even a module that only exports a number requires those
files to be installed. [CLI compile handler](../module.f.js)

### Proposal

Embed the generated common-runtime EDAG in the compiler built from
`fjs/module.f.js`. Evaluate the graph once, extract its `runtime` export,
and pass that value to the EDAG interpreter through `compileFile`'s runtime
loader. The in-memory compiler already does this. [In-memory compiler](../compiled/module.f.js)

Give clean regeneration an entry point independent of the shipped CLI.
The runtime generator can link the authored runtime and its imports with
`resolve(source)`. When the runtime source itself needs evaluation,
`interpret(noRuntime)` already supplies `undefined`.
[Runtime generator](../../nanvm/runtime/module.f.js) · [Runtime loader](../transpiler/module.f.js)

### Tasks

- [ ] Wire the embedded runtime into the shipped compiler.
- [ ] Run the release executable in a directory containing only a test module
  and its imported helper, with the package tree unavailable. Have the module
  call an array method supplied by the common runtime. Check the output and
  confirm that the compiler opens only the two source files for reading.
- [ ] Run `npm run gen:clean`, then `npm run gen` in a fresh process. Verify
  that it recreates the tracked `fjs/js/runtime/gen.edag.js` byte for byte.

### Related

- [EDAG interpretation and runtime loading](./interpret-edag.md)
- [Ship the full native compiler](../../../nanvm/fjsrs/todo/whole-compiler.md)
