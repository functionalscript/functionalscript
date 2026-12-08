# Value storage

Strings hold UTF-16 code units in an `Rc` slice or read them from a static
descriptor. Bigints likewise hold or borrow their magnitude words.
[String storage](./string.rs) · [Bigint storage](./bigint.rs)

An array holds an `Rc<[Any]>` or a reference to a `StaticArray` descriptor.
Reading its length only inspects the backing slice's length. Reading an
element of a static array loads that element's descriptor into an `Any`.
If the child is itself an array or object, its handle refers to the original
descriptor. [Array storage](./array.rs)

An object stores reference-counted properties or refers to a static
descriptor. A key lookup loads only the matching value. Enumerating own
entries reads values as the iterator advances. When raw entries contain
duplicate keys or out-of-order numeric keys, the iterator tracks the original
positions of the keys and their last writes. [Object storage](./object.rs) ·
[Own entries](../object/own_entries.rs)

Functions hold a static descriptor or a member of a reference-counted closure
group. The group owns the code and the captured frame. Compiled callbacks
read arguments and captures through an indexed view. [Function storage](../function/mod.rs)

Dropping the last reference to a nested value can recursively release its
children and overflow the stack. See [deep value drop](../../../todo/deep-value-drop.md)
and [array traversal](../../../todo/array-deep-nesting.md).
