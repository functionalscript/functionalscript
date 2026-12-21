## Unify the layout of static and dynamic blocks

**Priority:** P3
**Status:** open

### Problem

A value of a heap type points at a block: an array at its items, an object
at its slots, a function at its captured frame. A constant and a value the
program built are read the same way, yet the block is described by several
types that agree only by convention:

- A dynamic array has no declared item type. `storage::Array::as_slice`
  reads the block as `[Any]`, `View<Array>::item` and `Function`'s frame
  read it as `[ViewAny]`, and `ViewAny::slice` transmutes one to the other.
- `StaticArray` holds `[StaticAny; N]`.
- A dynamic object is read as `[storage::object::Slot]`, a key `String`
  and a value `Any`. `StaticObject` holds `[[StaticAny; 2]; N]`. Nothing
  ties the pair to the slot but the order of its two fields.
- A captured frame is written as `[Any]` by `CaptureFrame::move_to` and
  read as `[ViewAny]`.

A reader that lends an item writes `.view()` on an `&Any` it only has
because the block was first read as owners (`storage::Array::lend`,
`storage::Object::find`, `value_at`). A static block is read as `&[Any]`
too, which is harmless, since a constant drops nothing, but is not what
the bytes are.

### Proposal

Describe a block once, by what a reader sees:

- An array's items and a function's frame are `[ViewAny<'a>]`.
- An object's slots are `[Slot<'a>]`, with `key: ViewString<'a>` and
  `value: ViewAny<'a>`.
- `StaticArray<N>` and `StaticObject<N>` hold those same types at
  `'static`.

A static block is its items and nothing more. A dynamic block is the same
items, which it also owns: the functions that build it move owned values
in, and the functions that free it (`storage::destroy`,
`function::destroy`, `Partial`'s drop) drop each item. Those functions
already exist and already choose the item type at a pointer cast, so the
ownership stays where it is and only the declared type changes.

This is internal. Generated Rust and the public constructors keep their
shape.

#### `StaticAny` stays

`ViewAny<'static>` cannot replace `StaticAny` as the argument of
`StaticArray::new`. A `static` must be `Sync`, and `StaticAny` is, because
its constructors make only values that count nothing. A `ViewAny<'static>`
has no such guarantee: a view of a leaked counted value is one, and two
threads keeping it would race a count that is not atomic. So the
constructors keep taking `StaticAny`, and the field's type is the only
thing that may change. Both are transparent over the same sixteen bytes,
and the conversion runs in a `const fn` of a `static` initializer: nothing
is copied when the program runs.

#### The lifetime at rest

A block in dynamic memory has no lifetime to name. Each read chooses one
at its cast, as `ViewAny::items` does now. `Slot<'a>` gains a parameter
that means something only on the reading side.

#### Strings and bigints

A string points at code units and a bigint at magnitude words. Neither
block holds values, so neither has a view to hold, and a constant already
shares the layout of a built one. What differs is the form: a string
literal may be one byte a unit (`form::LITERAL_ASCII`) where a built
string is always UTF-16. Whether these two need anything is an open
question of this issue, not a decided part of it.

#### `identity`

`StaticArray` and `StaticObject` start with a word nothing reads. It gives
an empty constant an address of its own: without it `StaticArray<0>` has
no size, two of them may share an address, and two `[]` literals would
be `===`. A dynamic block has its count there. The word stays; the
unified description should say what it is for in both.

### Tasks

- [ ] Declare `Slot<'a>` with a `ViewString` key and a `ViewAny` value,
      and hold `[Slot<'static>; N]` in `StaticObject`.
- [ ] Read an array's items as `[ViewAny]`: `storage::Array::as_slice`
      answers views, and `ViewAny::slice` goes.
- [ ] Write and drop a captured frame through the same description as an
      array's items.
- [ ] Decide whether `StaticArray` declares its items as `ViewAny<'static>`
      or keeps `StaticAny`.
- [ ] Decide whether strings and bigints need anything.
- [ ] Update the [storage](../src/vm/storage/README.md) and
      [VM](../src/vm/README.md) documents.

### Related

- [static constants](./static-constants.md) — introduced the static
  descriptors this issue aligns with dynamic blocks.
- [borrow `Any` for read-only operations](./087-reduce-rc-clone.md) —
  introduced `ViewAny`, the type the blocks would be declared in.
- [deep value drop](./deep-value-drop.md) — the functions that free a
  block are where an iterative drop belongs.
