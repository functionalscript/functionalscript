## Unify the layout of static and dynamic blocks

**Priority:** P3
**Status:** wip

### Problem

A value of a heap type points at a block: an array at its items, an object
at its slots, a function at its captured frame. A constant and a value the
program built are read the same way, so the block should be described by
one type for both, with freeing a counted block as the only difference.

Blocks that hold values are described that way now
([storage](../src/vm/storage/README.md)). Blocks that hold code units and
words are not yet looked at.

### Current implementation

A block is described by what a reader sees:

- An array's items and a function's frame are `[ViewAny<'a>]`, read
  through `storage::values`.
- An object's slots are `[storage::object::Slot<'a>]`, a `ViewString` key
  and a `ViewAny` value.
- `StaticArray<N>` and `StaticObject<N>` hold those same types at
  `'static`.

A counted block also owns its items. Building it moves owned values in:
an array through `collect`, a frame through `CaptureFrame::move_to`, and an
object as a private owning slot of the same bytes, so that a source that
fails part way drops what it wrote. Freeing it lets go of each value by
its bytes in `storage::internal_drop`, which is also what dropping an `Any`
is: it gives up a reference, and the last one lets go of what the block
holds by the same function. A constant is never freed.

`Array::as_slice` answers views. `ViewAny::slice` remains for a slice of
owners a caller lends as arguments, which is no block.

#### `StaticAny` stays

`ViewAny<'static>` does not replace `StaticAny` as the argument of
`StaticArray::new` and `StaticObject::new`. A `static` must be `Sync`, and
`StaticAny` is, because its constructors make only values that count
nothing. A `ViewAny<'static>` has no such guarantee: a view of a leaked
counted value is one, and two threads keeping it would race a count that
is not atomic. The constructors convert in a `const fn` of a `static`
initializer, so nothing is copied when the program runs.

#### The lifetime at rest

A block in dynamic memory has no lifetime to name. Each read chooses one
at its cast. The parameter of `Slot<'a>` means something only on the
reading side.

#### `identity`

`StaticArray` and `StaticObject` start with a word nothing reads. It gives
an empty constant an address of its own: without it `StaticArray<0>` has
no size, two of them may share an address, and two `[]` literals would
be `===`. A dynamic block has its count there.

### Open question: strings and bigints

A string points at code units and a bigint at magnitude words. Neither
block holds values, so neither has a view to hold, and a constant already
shares the layout of a built one. What differs is the form: a string
literal may be one byte a unit (`form::LITERAL_ASCII`) where a built
string is always UTF-16. Whether these two need anything is undecided.

### Tasks

- [x] Declare `Slot<'a>` with a `ViewString` key and a `ViewAny` value,
      and hold `[Slot<'static>; N]` in `StaticObject`.
- [x] Read an array's items as `[ViewAny]`: `Array::as_slice` answers
      views.
- [x] Drop a captured frame through the function an array's items are
      dropped through.
- [x] Declare the items of `StaticArray` as `ViewAny<'static>`.
- [x] Let go of a value in one function of its bytes, `internal_drop`,
      which `Any`'s `Drop` calls and which recurs into a block.
- [x] Let go of a value of a known type by that type's function, with
      no type to find: the typed values and an object's keys.
- [x] Update the [storage](../src/vm/storage/README.md) document.
- [ ] Decide whether strings and bigints need anything.

### Related

- [static constants](./static-constants.md) — introduced the static
  descriptors this issue aligns with dynamic blocks.
- [borrow `Any` for read-only operations](./087-reduce-rc-clone.md) —
  introduced `ViewAny`, the type the blocks are declared in.
- [value storage](../src/vm/storage/README.md) — the iterative drop walks a
  block's values by the layout this issue unifies.
