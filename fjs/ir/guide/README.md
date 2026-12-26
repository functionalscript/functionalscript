# How to read Code IR

Suppose a function takes a byte and returns the same byte. Where does the
compiler know that its result lies between 0 and 255? Where does it decide
to use a 32-bit register? Those questions have different answers. Code IR
keeps the range visible until the backend chooses how to carry it.

Code IR is a typed, low-level intermediate representation (IR): data
that describes a computation between source translation and machine-code
generation. It is intended
to serve different source languages and runtime systems; FunctionalScript
is its first major application, and WebAssembly and C its current targets.
The examples in this guide describe what exists today, not a promise
that other language backends are already available.

## Follow the byte

1. **Describe the computation.** A producer can build a function with
   `fn([['x', u(8)]], u(8), x => x)`. The callback runs while building
   the body. Its argument stands for a read of the parameter. The finished
   body is data, `['get', 'x']`. No byte has passed through it yet.
2. **Establish its type.** The [checker](../check/module.f.js) looks up
   `x` in the function scope. Its range is `int(0n, 0xffn)`, which fits
   the declared result. The checked body pairs that type with the read.
3. **Choose a representation.** The [WASM emitter](../wasm/module.f.js)
   can carry the range in an `i32`. A signed byte also fits an `i32`.
   The WASM signature alone cannot tell you which input promise was made.

## Two ways in

[Constructors](../module.f.js) let proofs and runtime authors describe a
module directly. The [lowerer](../from_fast/README.md) starts further
upstream, with the normalized function tree (FAST) produced by
[EDAG to FAST](../../edag/to_fast/README.md). It translates the source
forms it supports into the same module data. Finding a constructor tells
you what you can write by hand. Look in the lowerer to see which source
expressions actually produce it.

## Two questions about a module

**Is it typed?** A producer supplies signatures and bodies. Checking
annotates individual terms and infers which functions may fail. The
[printer](../print/module.f.js) helps inspect the data. Its text is never
required as input to the next pass.

**Who releases a value?** A plain module can read a managed value repeatedly.
The [lifetime pass](../lifetime/module.f.js) makes copies and releases
explicit. The [owned checker](../check/owned/module.f.js) verifies consumption
on each path. A byte needs no such bookkeeping. When reading a proof, look
for both the stage it checks and the annotations it inspects.

## Where a call goes in FunctionalScript

Start with the module name on the call. A call to `self` stays in the
module. An imported interface supplies signatures so the checker can
reason about a call before its implementation is available.

- [L0](../l0/module.f.js) exposes core runtime operations, including how
  to inspect a value whose kind is unknown. Its host import is `fjs:l0`.
- [L1](../../wasm/runtime/l1/module.f.js) implements language operations
  such as equality. Some have FunctionalScript bodies that can themselves
  be lowered. The [native interface](../native/module.f.js) describes the
  rows without such bodies, supplied through `fjs:l1-native`.

For a concrete comparison, the [host proof](../from_fast/proof.mjs) runs
lowered string comparisons against L1. Follow the comparison in L1 for
the algorithm, then look at L0 for how it reads individual string units.
The [reference](../README.md) says what the IR holds today, and the
[slice history](../todo/slices.md) when each capability arrived.

## Continue reading

Start with chapters 1–4 for the IR itself, then follow chapters 5–8
for its FunctionalScript application and WebAssembly (WASM) target.
The internals below are optional reading paths into individual passes.

1. [Reading a module](./representation.md)
2. [Values, representations and resources](./values.md)
3. [Control flow and ownership](./semantics.md)
4. [What checking and proofs establish](./proofs.md)
5. [From normalized FAST to WASM](./compilation.md)
6. [Two functions from source to result](./examples.md)
7. [Building a runtime in Code IR](./runtime.md)
8. [Crossing a host boundary](./boundaries.md)

## Internals

[Inside the Code IR checker](./checker.md) follows a local binding, a
constant read through two calls, and failure inference across a module.

- [Integer ranges and flow refinement](./refinement.md)

- [How the lifetime pass inserts copies and releases](./lifetime.md)

- [Inlining and safe substitution](./inlining.md)

- [Runtime linking and heap roots](./linking.md)

- [WASM instruction selection and module layout](./emission.md)
