# Value storage

A string, bigint, array, object or function is a pointer to its data. A value
the program built points into a counted block, whose count sits before the
data, and holds the data's length. A constant array, object or function
points at a `static` of the program that is laid out as that block is, so a
read does not ask which of the two it has.
[The value](../internal/value.rs) · [Constants](../static_value.rs)

A string built while the program runs points at its UTF-16 code units, and a
bigint at its magnitude words, with its sign in the value. A string or bigint
constant points at the descriptor that names it, which holds its units or
words: that address is the literal's identity.
[String storage](./string.rs) · [Bigint storage](./bigint.rs)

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

Dropping the last reference to a nested value can recursively release its
children and overflow the stack. See [deep value drop](../../../todo/deep-value-drop.md)
and [array traversal](../../../todo/array-deep-nesting.md).
