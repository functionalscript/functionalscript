# Value storage

A runtime [string](./string.rs) holds UTF-16 code units in an `Rc` slice
or reads them from a static descriptor. [Arrays and bigints](./container.rs)
share a container. A static array projects its children on first access.
An [object](./object.rs) holds reference-counted properties or loads a
property directly from a static descriptor.

[Functions](../function/mod.rs) hold a static descriptor or a member of a
reference-counted closure group. The group owns the code and the captured
frame, and a sibling reference identifies a member by its index.

Dropping the last reference to a nested value can recursively release its
children and overflow the stack. See [deep value drop](../../../todo/deep-value-drop.md)
and [array traversal](../../../todo/array-deep-nesting.md).
