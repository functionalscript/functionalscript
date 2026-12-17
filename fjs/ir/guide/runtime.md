# Building a runtime in Code IR

A compiler needs more than arithmetic and control flow. A source
language may also need operations on strings, objects and other values.
Those operations can themselves be implemented in Code IR, rather
than built into its instruction set. FunctionalScript provides an
example of this approach.

## One operation, different representations

Consider a function that compares two strings. It needs to know their
lengths and read their UTF-16 code units. It does not need to know
where those units are stored.

The FunctionalScript [L0 interface](../l0/module.f.js) exposes these
operations as String.length and String.unit. The checker can use their
signatures before the implementation is linked.

There are several ways to implement the same operations:

- Keep the string in external storage and access it through a handle.
- Pack a sufficiently small string into the value itself and decode
  its units when needed.
- Store a larger string in linear memory and read its units there.

These are not three different source-language string types. The
representation can change without changing the comparison algorithm.
Packing eligibility depends on the contents as well as the length;
a string that does not fit must still have a valid representation.

The current runtime uses inline short strings and memory-backed long
strings, as well as static literal storage. Host-backed paths also
exist. See [emission](./emission.md) for literal construction.

## Choose compatible components

The original [modular runtime memo](../../../doc/sasha-gil/wasm/modular-runtime.md)
also considers decoding a short string once into locals instead of
decoding it on every read. This trades local storage for repeated
decoding work. The [short-string design](../../../doc/sasha-gil/ir/short-strings.md)
and [String manifests](../runtime/string/module.f.js) record this
experiment; the presence of a manifest does not establish that every
variant is a complete, selectable runtime today.

String semantics and memory management are distinct concerns. A
packed value needs no separately allocated string storage; a
memory-backed value needs its storage to remain valid while in use.
The [resource contracts](./values.md) explain how the IR expresses
responsibility for values without making their machine carriers
their public types.

The runtime must nevertheless agree on how values are represented,
which operations create owners, and how those owners are released.
Changing an allocator behind a compatible interface is different
from changing the encoding shared by String and Any. The latter
may require replacing several components together.

## Compose before execution

A runtime operation can begin as a call through an imported
interface. When its implementation is available as IR, the linker
can include the required definitions in the program. Inlining can
then expose the implementation to further compilation passes.

This does not require a dynamically loaded plugin for every string
operation, nor does it guarantee that every call disappears.
The [linking chapter](./linking.md) follows an actual runtime
dependency into the linked program; [inlining](./inlining.md)
explains the conditions on substitution.

The aim is to make implementation choices independently where
their contracts allow it, without sacrificing the information
needed for checking and efficient compilation. String is one
example, not a prescribed decomposition of every runtime.
Other source languages can choose their own runtime interfaces
and representations.

[Back to the guide](./README.md)
