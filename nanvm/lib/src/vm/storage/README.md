# Value storage

A string, bigint, array, object or function is a pointer to its data, with
the data's length in the value. A value the program built points into a
counted block, whose count sits before the data. A constant points at a
`static` of the program that has the same layout, so a read does not ask
which of the two it has. [The value](../internal/value.rs) ·
[Constants](../static_value.rs)

A string points at its code units: UTF-16, or one byte each for an ASCII
literal. A bigint points at its magnitude words and keeps its sign in the
value. A literal is identified by the address of its units, so the program
holds them in a `static` of their own.
[String storage](./string.rs) · [Bigint storage](./bigint.rs)

A block that holds values is described once, by what a reader sees: an
array's items and a function's captured values are `ViewAny`, and an
object's properties are `Slot`, a `ViewString` key and a `ViewAny` value.
`StaticArray` and `StaticObject` hold those types at `'static`, so a
constant's block and a counted one are one layout under one name. A counted
block also owns what it holds. Only building and freeing it say so: owned
values are moved in, and when nothing keeps the block `internal_drop` lets
go of each by its bytes. Dropping an `Any` is that function too, so a block
is never read as owners to be dropped. A constant is never freed.
[Blocks](./mod.rs)

`internal_drop` is two tests, inlined wherever a value dies: whether the
value is counted, and whether its reference was the last. Only the last
one makes a call, to `destroy`, which finds what the block is by its type.
A value whose type is known where it dies has no type to find:
`drop_string`, `drop_bigint`, `drop_array`, `drop_object` and
`drop_function` are the same two tests and then that type's own code.
`String`, `BigInt`, `Array`, `Object` and `Function` drop by theirs, and so
does the key of an object's property, which is most often a constant and
then costs its one test.

A container nothing keeps is emptied in one frame, however deep its values
nest. Its values are let go of from the last to the first. One that is a
container kept by nothing else is emptied before the rest of the block it
was in, and the way back is kept in that outer block, which nothing reads
any more: its header holds the position of the value in place of the count,
and the slot the value was read from holds the container the outer block is
itself emptied for. So a drop takes no stack for the nesting and no memory
but the blocks it frees.

An array points at its items, each a value. Reading its length reads the
value alone. An item of a constant array is itself a constant, and loading
it copies sixteen bytes. [Array storage](./array.rs)

An object points at its properties. A key lookup loads only the matching
value. Enumerating own entries reads values as the iterator advances. When
raw entries contain duplicate keys or out-of-order numeric keys, the
iterator tracks the original positions of the keys and their last writes.
[Object storage](./object.rs) · [Own entries](../object/own_entries.rs)

A function points at a static function or at a closure group, and names its
member of the group by index. The group owns the code and the captured
frame. Compiled code reads arguments and captures as views.
[Function storage](../function/mod.rs)

Reads that follow the nesting of a value are tracked in
[array traversal](../../../todo/array-deep-nesting.md).
