# WASM instruction selection and module layout

Start at `emit` in the [emitter](../wasm/module.f.js) with a
[checked module](./checker.md). At this point every operand has a type.
That information determines how many stack values an expression leaves,
which instructions consume them and what conversions the caller needs.

## Why adding two small words can require a larger one

Compare the first two cases in `integers` in the
[emitter proofs](../wasm/proof.f.js). Adding two bytes produces a result
between 0 and 510. Both reads and the sum fit one 32-bit word, so the
instruction sequence ends in `i32.add`.

Change the first input to `u(32)`. Each input still fits an `i32`,
but the sum can exceed the largest unsigned 32-bit integer. The proof
gives the result a 33-bit range and expects these instructions.

```wat
local.get 0
i64.extend_i32_u
local.get 1
i64.extend_i32_u
i64.add
```

Both extensions occur before addition. Extending a wrapped sum afterward
would already have lost the carry. For instance, adding one to
`0xffff_ffff` should yield `0x1_0000_0000`.

Signedness belongs to the individual input. The proof subtracting a
byte from an `i(32)` sign-extends the first operand and zero-extends
the second. Applying one extension rule to both operands would turn
a negative first operand into a large positive number.

## When can the emitter discard high bits?

The same proof subtracts two integers each between 2 to the power of 40
and that value plus one. Both reads require 64 bits. Their difference
can only be -1, 0 or 1. An `i64.sub` followed by `i32.wrap_i64`
preserves the result in its smaller signed representation.

A related case occurs after [branch refinement](./refinement.md).
The storage for a local keeps its original width. A particular read
inside an arm may have a narrower type. When that read fits 32 bits,
the emitter can wrap it there without changing storage shared with
the other arm.

For comparisons, inspect [compareIn](../module.f.js). Comparing a
`u(32)` with an `i(8)` needs a common representation for both the
largest unsigned word and a negative integer. The `eq` proof extends
both to 64 bits even though the result is just a boolean.

## Count stack values before following locals

A product contributes the values of its fields in declaration order.
Unit contributes zero. A product containing a byte, unit and a double
therefore contributes an `i32` and an `f64`. The emitter can read a
field of a local directly from the corresponding flattened locals.
For a computed product it must evaluate the producer once, preserve
the selected values and discard the others. Multi-value control
constructs use signatures in the type section.

A sealed type uses its declared carrier. In the `narrow` proof the
module defines a sealed type with an `i32` carrier. The generated
functions for sealing and unsealing each contain only a local read.
The checker distinguishes the two types even when their bit layouts
require no conversion.

## Assemble the module

1. `inlineHooks` expands eligible hooks introduced during lifetime
   rewriting. [Inlining](./inlining.md) explains why this happens late.
2. The emitter partitions interfaces. Hosted functions and constants
   require imports. An interface marked `instructions` describes target
   operations such as memory accesses that become WASM instructions.
3. The emitter scans function bodies and constant initializers for
   literals. Equal spellings of the same type share a literal. The
   start function sets literal globals before `init` evaluates constants.
   A sealed type with a literal encoding can use an inline short box or
   a static length-prefixed UTF-16 block in the data segment. The static
   block is eight-aligned; its address is combined with the static tag.
   Other literal encodings use the maker call. Inspect `forms` and
   `startCode` in the emitter to distinguish these paths.
4. Taking a function's address requires a slot in a `funcref` table.
   An active element segment populates the slots. A `code` value is an
   `i32` table index, and `call_ref` becomes `call_indirect` with the
   required signature. The function index used by a direct call and
   the slot used by an indirect call belong to different index spaces.

With a host-provided table, `table_base` tells the module where its
slots begin. The element segment and computed addresses use the same
base. A module needing a table only for itself can define its own.
The host reads three unsigned LEB128 values from `fjs.layout`, in order:
data bytes, scratch bytes and table entries, and a fourth, 1, where the
module's strings may have units of one byte. Scratch is separate from
static string payloads and supports word operations such as
`Words.read_words`. The [layout codec](../wasm/layout/module.f.js) reads
an absent section as zeros and refuses a malformed one. The loader must provide the required resources before
instantiation; `data_base` must preserve the alignment of static blocks.

## Locate a mismatch

The [structural proofs](../wasm/proof.f.js) print the emitted syntax
tree as WAT. Use those expectations to inspect widths, local reads
and instruction order. The [host runner](../wasm/testlib.mjs) instead
passes the tree to the [binary writer](../../media/wasm/binary/write/module.f.js),
validates the bytes and executes exports. A valid binary can still
compute a wrong answer. For a wrong signed result, compare the operand
extensions first, then check how the host interprets the returned bits
at the [JavaScript boundary](./compilation.md).
