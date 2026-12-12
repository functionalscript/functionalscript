# Modular Runtime

Here go loosely structured notes on how FJS compiler backend could be integrated with pluggable runtime modules, yielding a flexible experimentation platform.

Initially we target WASM code generation in addition to the currently existing Rust code generation. When the new system is mature enough, we will move Rust code generation to it. Later we will add more code generation target platforms (e.g. C++, Zig, LLVM IR, Binaryen IR).

In this memo we sketch use cases to figure out the future system design.

## Why modular?

When possible we want to make decisions of how to implement this or that feature set for a given runtime independent from each other (orthogonal). Besides, on some occasions it could be possible to provide a unified implementation of a feature set that serves several target platforms. Experimenting with feature combinations we will be able to figure out per-target packages that work best for this or that kind of applications (while compiling for  a given target).

In accordance with that strategy we plan for contract flexibility between FJS's code generation component and pluggable runtime modules. Thus each module specifies supported target platforms plus (maybe) compatibilities with other runtime modules. How exactly we should organize these specifications, we will figure out after considering use cases listed below.

## Stack frame offsets are a compile-time notion

Runtime module functions below take "stack frame offsets" as parameters. These offsets exist only while the code generator works: the functions of a runtime module are inlined into the generated code as fragments, and an offset is simply the index of a local (or of a group of locals) that the code generator assigns. Nothing at run time takes the address of a stack slot, so no shadow stack in linear memory is needed. WASM has no addressable stack: its operand stack and locals have no addresses, and a called function cannot read or write its caller's locals.

If a runtime module function is ever called rather than inlined, an offset has to become an address in linear memory, that is, a shadow stack, as in Rust or C compiled to WASM. Another option is to pass the unpacked value itself, as function results and arguments. These options are out of scope for this memo.

## Value representations

The November 2026 proposal compares two value layouts for generated WASM.
It calls the pointer-based model “Naive” and proposes packing short values
into NaN payloads in the second model. Both would expose the same L0
interface for reading strings and bigints. The “Naive” model assumes a heap
allocation per value and a reference-count increment on every copy.
[NaN-boxing design](../../sergey-shandar/nanvm/README.md).

In the Rust implementation, `Any` holds its tagged value inline. Scalars
copy directly. Cloning an owned string or bigint shares its reference-counted
storage, while a static literal borrows its descriptor. Inspecting through a
borrow leaves the reference counts alone. The L0 WASM exports use these
same concrete values.
[Value storage](../../../nanvm/lib/src/vm/storage/README.md) · [L0 ABI](../../../nanvm/lib/src/l0/abi.rs).

## Naive, NaN CPU-saving, and NaN memory-saving String runtime modules

The proposal considers three String modules for the two WASM layouts. The
memory-saving variant decodes each access from the value. The CPU-saving
variant unpacks short strings into extra frame slots for repeated access.
Experiments could select different trade-offs for strings and bigints.

Overall we plan to experiment on 3 variations of behavior for short strings, all hidden under the following unified interface to String values in runtime that consists of 3 functions:

- The initializing 'unpack' operation that logically "creates" a String value out of an 'any' value. It takes the stack frame offset of the 'any' value as the first parameter. In its static manifest, the current runtime module claims how many stack frame slots it needs for the unpacked value, maximum. The code generation components designates requested stack frame slots and passes the starting offset as the second and last parameter to 'unpack'. Each of the remaining 2 functions takes that stack frame offset of the unpacked value slots as the first parameter as well. By a convention, in case the String runtime module does not do any actual unpacking, the unpacked value offset points to the originating 'any' value slot.
- The 'length' accessor; the unpacked value stack frame offset is the one and only parameter.
- The 'at' indexer that takes a parameter within 0...(length-1) range to get a corresponding UTF16 character value; the unpacked value stack frame offset is the first parameter and the index value is the second parameter. The code generator ensures that the case of index-out-of-range situations in 'at' calls are handled in a safe manner.

Logically, the code generator tracks the lifetime of the unpacked string till the last access, after which it would issue a 'drop' call (with 'drop' being the fourth function of a String runtime module). However in the current design presented here, such 'drop' is a no-op call in each of 3 implementation so we don't introduce this function for the sake of simplicity.

Besides the stack frame slots requirement, a String runtime module specifies 3 references to the above mentioned functions it its manifest. As we see below, on occasions a String runtime module can specify a null reference for this or that function designating the fact that the corresponding function is a no-op.

By a convention, when a String runtime module that specifies zero stack frame slots for the unpacked value, the code generator provides the originating 'any' value offset for 'length' and 'at' calls. In any case, the code generator keeps the originating 'any' slot designated till the last access moment, after which that slot can be reused similarly to unpacked value slots (if any).

The Naive VM string module claims one stack frame slot of a size of a heap pointer (a 32-bit or a 64-bit value). 'Unpack' extracts a string heap pointer from 'any' struct into that slot. 'Length' and 'at' access the aside string struct referred by that pointer.

The CPU-saving NaN VM string module claims one stack frame slot for the short string length value (an `i32` local, since a WASM local is at least 32 bits) (in 0..8 range with 0 being a special value corresponding to the long string case), followed by 8 16-bit character value slots for an unpacked short string (since according to doc/sergey-shandar/nanvm/README.md a NaN VM value can carry 8 6-bit character codes of a short string). When that length value is 0, the next stack frame slot keeps a long string pointer that is handled in same way as in Naive VM string module. In case of a short string, 'unpack' places the decoded short string length (in 1..8 range) and then extracts short string character codes in correspondent stack frame slots. 'Length' and 'at' check the short string length value, doing the long string data access in case when that value is zero. In the case of non-zero short string length value, 'length' returns that value, and 'at' access the stack frame slot corresponding to the given index in one of 8 16-bit stack frame slots following the length value stack frame slot.

The memory-saving NaN VM string module specifies zero stack frame slots requirement for the unpacked string value, thus claiming, by a convention, that it needs the originating 'any' value stack frame access for 'length' and 'at' (which perform decoding of NaN 'any' value each time). Since there is no actual unpacking, 'unpack' function reference is null in the manifest.

## Related designs

- [L0 design §2](./l0-design.md#2-typed-values-exist-only-in-the-compiler) and [§16](./l0-design.md#16-four-string-functions-that-need-no-memory): what an unpacked string adds to L0's typed values and string functions.
- [Inline fragments](./inline-fragments.md#runtime-modules): runtime module functions are fragments, and the manifest lists them.
- [Code IR, choice 13](../ir/ir-design.md#13-an-unpacked-string-is-an-ir-type-laid-out-by-the-runtime-module): how the IR names an unpacked string, and how an emitter lays it out from the manifest.
- [A modular L0](./modular-l0.md): L0 itself split into runtime modules, with this String module as one of them.
- [README](./README.md#decisions): the decisions taken from this memo.
