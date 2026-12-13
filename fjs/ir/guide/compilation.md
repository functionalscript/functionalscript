# From normalized FAST to WASM

There are two useful starting points. To debug a single typed function,
follow `fromText` in the [host proof](../from_fast/proof.mjs). To find
where runtime implementations enter a program, follow the final linking
expression in the [lowerer](../from_fast/module.f.js). Both paths produce
the [module data](./representation.md) consumed by later passes.

## Lower selected functions

The proof reads source text and calls [sourceOf](../from_fast/testlib.f.js)
to obtain normalized FAST and imports. It then evaluates
`lower(table, r)(fast, imports)`. The table selects functions and describes
their signatures. The runtime argument tells lowering which runtime
operations are available. The sample uses the default `null`. The string
helpers use `stringsRuntime`.

On success, the result contains an IR module. A refusal here means the
lowerer could not translate the input under those assumptions. Check
the [supported source forms](../from_fast/README.md) before investigating
the emitter. The proof unwraps success with `assertOk` because these
fixtures are expected to lower.

## Assemble a linked program

Read the nested calls around `inlineHinted` from the inside out. Each
successful result feeds the next transformation. An error skips the
remaining transformations.

1. [Link](../from_fast/link/module.f.js) the L1 definitions reachable
   from the program. A formerly external operation can now have a body
   in the module, under a name such as `l1.add`.
2. Rewrite records and literals, then root constants that can refer to
   heap blocks. A constant may have to survive many calls to exports.
3. Link Any, String and the selected heap. The runtime configuration
   determines which heap implementation and checks are included.
4. Bracket each entry that a host calls with the Heap's `enter` and
   `leave`. Export bodies move under `bracket.body.*`. The driver
   removes that internal prefix from errors reported to users.
5. Run the [inline pass](../inline/module.f.js). For a function marked
   `always`, it binds the arguments and copies the body with fresh local
   names. This happens before lifetime analysis so the new uses count.

## Establish ownership and check again

The scalar sample can go straight to the host runner. The string fixture
first calls [lifetime](../lifetime/module.f.js). That pass calls
`checkPlain`, uses the typed constants and functions to determine where
to insert ownership operations, and returns a module with rewritten
bodies. The annotations from the input describe the old tree.

The [runner](../wasm/testlib.mjs) calls `check(m)` on the module it
receives. This establishes types and failure effects for the actual
bodies and checks [ownership](./semantics.md). Only a successful
`Checked` value reaches emission. The [inline proofs](../inline/proof.f.js)
also exercise the sequence `inline`, `lifetime`, `check` in isolation.

## Cross the target boundary

The [emitter](../wasm/module.f.js) produces a WASM syntax tree. The
[binary writer](../../media/wasm/binary/write/module.f.js) encodes it.
The runner validates the bytes with `WebAssembly.validate` before
compiling them. Validation checks the target module. A valid module
can still compute the wrong result, so the runner also compares each
export with its reference implementation.

- An integer range fitting 32 bits travels in an `i32`, a wider supported
  range in an `i64`. The JavaScript API reads these as signed numbers
  and bigints respectively. An unsigned 32-bit result with every bit set
  therefore arrives as `-1`. Interpret the bits using the IR signature.
- A product contributes its fields in order. Unit contributes no values.
  A unit result appears as `undefined` in JavaScript.
- In the counting host an Any value travels as a 64-bit encoded value,
  which may contain a handle or carry a value directly. The runner
  reads an owned result and releases it before comparing live cells
  against the state after initialization.

A target restriction can surface before emission. For example, the
[checker proof](../check/proof.f.js) rejects conversion of an unrestricted
`u(64)` to a float. Some integers in that range would round. Even an
input that happens to be small cannot justify the conversion for the
whole declared range.
