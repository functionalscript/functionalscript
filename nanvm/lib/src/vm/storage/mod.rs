//! What a value of each heap type points at, and how it is built, read and
//! freed. Each type here is an [`Any`](crate::vm::Any) of one type under a
//! name of its own; a constant and a value the program built are read the
//! same way.

mod array;
pub(super) mod bigint;
pub(super) mod object;
pub(super) mod string;

pub(super) use array::Array;
pub(super) use bigint::BigInt;
pub(super) use object::Object;
pub(super) use string::String;

use crate::vm::{
    ViewAny, function,
    internal::value::{self, Internal, Type, free},
};

/// The `count` values a block holds, seen where it holds them: the items of
/// an array and the captured values of a function. A constant's block and a
/// counted one are these same views; a counted block also owns them, which
/// only [`destroy_container`] acts on.
///
/// # Safety
///
/// `v` points at `count` values that nothing frees during `'a`.
pub(super) unsafe fn values<'a>(v: Internal, count: usize) -> &'a [ViewAny<'a>] {
    // SAFETY: by the caller's contract; a view is the bytes of a value.
    unsafe { v.items(count) }
}

/// Whether the caller's reference to `v` was the last one to a counted
/// block. A constant or a scalar has nothing to give up. These two tests
/// are all a place where a value dies holds, so a block that is still kept
/// costs no call.
///
/// # Safety
///
/// If `v` is counted, its block is live and the caller gives up one
/// reference to it.
#[inline]
unsafe fn last(v: Internal) -> bool {
    // SAFETY: by the caller's contract.
    v.is_dyn() && unsafe { value::release(v.ptr()) }
}

/// Lets go of a value of any type by its bytes: what dropping an [`Any`]
/// is. The last reference finds what the block is by its type, in
/// [`destroy`]. A value whose type is known where it dies is let go of by
/// the function of that type below, which has no type to find.
///
/// # Safety
///
/// As [`last`].
#[inline]
pub(super) unsafe fn internal_drop(v: Internal) {
    // SAFETY: by the caller's contract; a block nothing keeps is destroyed once.
    unsafe {
        if last(v) {
            destroy(v);
        }
    }
}

/// Lets go of a string: its block holds code units and no value.
///
/// # Safety
///
/// As [`last`], and `v` is a string.
#[inline]
pub(super) unsafe fn drop_string(v: Internal) {
    // SAFETY: by the caller's contract.
    unsafe {
        if last(v) {
            free_block(v.ptr(), v.len() as usize * size_of::<u16>());
        }
    }
}

/// Lets go of a bigint: its block holds words and no value.
///
/// # Safety
///
/// As [`last`], and `v` is a bigint.
#[inline]
pub(super) unsafe fn drop_bigint(v: Internal) {
    // SAFETY: by the caller's contract.
    unsafe {
        if last(v) {
            free_block(v.ptr(), v.len() as usize * size_of::<u64>());
        }
    }
}

/// Lets go of an array.
///
/// # Safety
///
/// As [`last`], and `v` is an array.
#[inline]
pub(super) unsafe fn drop_array(v: Internal) {
    // SAFETY: by the caller's contract.
    unsafe {
        if last(v) {
            destroy_container(v);
        }
    }
}

/// Lets go of an object.
///
/// # Safety
///
/// As [`last`], and `v` is an object.
#[inline]
pub(super) unsafe fn drop_object(v: Internal) {
    // SAFETY: by the caller's contract.
    unsafe {
        if last(v) {
            destroy_container(v);
        }
    }
}

/// Lets go of a function.
///
/// # Safety
///
/// As [`last`], and `v` is a function.
#[inline]
pub(in crate::vm) unsafe fn drop_function(v: Internal) {
    // SAFETY: by the caller's contract.
    unsafe {
        if last(v) {
            destroy_container(v);
        }
    }
}

/// Frees the block of `v` and lets go of what it holds, by its type.
///
/// # Safety
///
/// `v` is a counted value whose block nothing keeps any more.
#[inline(never)]
unsafe fn destroy(v: Internal) {
    // SAFETY: by the caller's contract; each type frees the block it lays out.
    unsafe {
        match v.type_() {
            Type::String | Type::BigInt => free_leaf(v),
            Type::Array | Type::Object | Type::Function => destroy_container(v),
            Type::Undefined | Type::Null | Type::Boolean | Type::Number => {
                unreachable!("a scalar points at no block")
            }
        }
    }
}

/// Frees the block of a string or a bigint, which holds no value.
///
/// # Safety
///
/// `v` is a counted string or bigint whose block nothing keeps any more.
#[inline]
unsafe fn free_leaf(v: Internal) {
    let unit = if matches!(v.type_(), Type::String) {
        size_of::<u16>()
    } else {
        size_of::<u64>()
    };
    // SAFETY: by the caller's contract; a string's block is its `len` code
    // units and a bigint's its `len` words.
    unsafe { free_block(v.ptr(), v.len() as usize * unit) }
}

/// How a container lays out its values: where its block starts, and how
/// many values a slot of it is, the last of which is the value it holds. An
/// array's items and a function's captured values are a slot each; an
/// object's slot is a key and then a value. No address is made here, so a
/// container that holds nothing, whose block has no slot, is as good as any.
#[inline]
fn value_slots(v: Internal) -> (*mut Internal, usize) {
    let start = v.ptr().cast_mut().cast::<Internal>();
    let step = if matches!(v.type_(), Type::Object) {
        2
    } else {
        1
    };
    (start, step)
}

/// The value the slot at `position` holds, in a block [`value_slots`] laid out.
///
/// # Safety
///
/// The block has a slot at `position`.
#[inline]
unsafe fn value_slot(start: *mut Internal, step: usize, position: usize) -> *mut Internal {
    // SAFETY: by the caller's contract the whole slot is in the block.
    unsafe { start.add(position * step + step - 1) }
}

/// Frees the block of a container whose values are let go of already, and
/// what else it holds: an object's keys, a function group's members. Neither
/// holds a value, so this never nests.
///
/// # Safety
///
/// `v` is a counted array, object or function whose block nothing keeps,
/// and none of its values is owned any more.
#[inline]
unsafe fn free_container(v: Internal) {
    let len = v.len() as usize;
    // SAFETY: by the caller's contract; each type frees the block it lays out.
    unsafe {
        match v.type_() {
            Type::Array => free_block(v.ptr(), len * size_of::<Internal>()),
            Type::Object => {
                // Each key is read by its address, with no slice of the
                // slots: a value among them may be a link by now, and the
                // outermost container's is not the bytes of a value.
                let slots = v.ptr().cast::<Internal>();
                for i in 0..len {
                    drop_string(slots.add(2 * i).read());
                }
                free_block(v.ptr(), len * size_of::<[Internal; 2]>());
            }
            Type::Function => free_block(v.ptr(), function::drop_members(v)),
            _ => unreachable!("only a container holds values"),
        }
    }
}

/// The container a block is emptied for, where the block keeps it: a slot
/// holds a value or this, and no container is the outermost one's.
type Link = Option<Internal>;

const _: () = assert!(size_of::<Link>() == size_of::<Internal>());

/// Lets go of the values of a container and frees its block, and so on for
/// each container among them that nothing else keeps, however deep they
/// nest, in no more stack than this one frame and no memory but the blocks
/// being freed.
///
/// A block is emptied from its last value to its first. A value that is a
/// container kept by nothing else is emptied before the rest of the block
/// it was in. The way back is kept in that outer block, which nothing reads
/// any more: its header holds the position of the value, in place of the
/// count that is over, and the slot the value was read from holds the
/// container the outer block is itself emptied for.
///
/// # Safety
///
/// `v` is a counted array, object or function whose block nothing keeps any
/// more.
#[inline(never)]
unsafe fn destroy_container(v: Internal) {
    let mut current = v;
    let mut position = v.len() as usize;
    let mut up: Link = None;
    // SAFETY: by the caller's contract `current` is a container nothing
    // keeps, and so is each container this moves to: a value whose last
    // reference its block gave up, or the block a link was written for. The
    // values at and after `position` are let go of, and those before it are
    // owned.
    unsafe {
        let (mut slots, mut step) = value_slots(current);
        loop {
            while position > 0 {
                position -= 1;
                let slot = value_slot(slots, step, position);
                let item = slot.read();
                if !last(item) {
                    continue;
                }
                match item.type_() {
                    Type::String | Type::BigInt => free_leaf(item),
                    // nothing to empty, so no way back to keep
                    _ if item.len() == 0 => free_container(item),
                    _ => {
                        slot.cast::<Link>().write(up);
                        value::set_position(current.ptr(), position);
                        up = Some(current);
                        current = item;
                        position = item.len() as usize;
                        (slots, step) = value_slots(current);
                    }
                }
            }
            free_container(current);
            let Some(outer) = up else { return };
            current = outer;
            position = value::position(current.ptr());
            (slots, step) = value_slots(current);
            up = value_slot(slots, step, position).cast::<Link>().read();
        }
    }
}

/// Frees a block, out of line: the check of its layout is kept out of the
/// places a value dies.
///
/// # Safety
///
/// As [`free`].
#[inline(never)]
unsafe fn free_block(data: *const u8, bytes: usize) {
    // SAFETY: by the caller's contract.
    unsafe { free(data, bytes) }
}

#[cfg(test)]
mod tests {
    use crate::vm::{
        Any, Nullish, String, ToAny, ToArray, ToObject,
        internal::value::references,
        test::{
            deep::{DEPTH, nested_arrays, nested_objects, small_stack},
            function::{identity, returns},
        },
    };

    fn null() -> Any {
        Nullish::Null.to_any()
    }

    fn text(s: &str) -> Any {
        String::from_utf8(s).to_any()
    }

    /// `leaf` in `depth` closures, each capturing the one before.
    fn nested_closures(depth: usize, leaf: Any) -> Any {
        (0..depth).fold(leaf, |a, _| returns(a))
    }

    /// A container that holds nothing has no slot to find a value in.
    #[test]
    fn empty() {
        drop([].to_array());
        drop([].to_object());
        drop(identity());
        drop([[].to_array().to_any(), [].to_object().to_any()].to_array());
    }

    #[test]
    fn deep_arrays() {
        small_stack(|| drop(nested_arrays(DEPTH, null())));
    }

    #[test]
    fn deep_objects() {
        small_stack(|| drop(nested_objects(DEPTH, text("leaf"))));
    }

    #[test]
    fn deep_closures() {
        small_stack(|| drop(nested_closures(DEPTH, null())));
    }

    /// An array in an object in a closure, over and over.
    #[test]
    fn deep_mixed() {
        small_stack(|| {
            drop((0..DEPTH).fold(null(), |a, _| {
                returns(
                    [(String::from_utf8("a"), [a].to_array().to_any())]
                        .to_object()
                        .to_any(),
                )
            }));
        });
    }

    /// The nesting is the first value of each block, a middle one and the
    /// last, among values that are no container and containers that nest no
    /// further, so the way back is kept at every position.
    #[test]
    fn deep_among_siblings() {
        small_stack(|| {
            let leaves = || [text("x"), null()].to_array().to_any();
            let first = (0..DEPTH).fold(null(), |a, _| {
                [a, text("s"), leaves(), [].to_array().to_any()]
                    .to_array()
                    .to_any()
            });
            let middle = (0..DEPTH).fold(null(), |a, _| {
                [leaves(), text("s"), a, null(), leaves()]
                    .to_array()
                    .to_any()
            });
            let last = (0..DEPTH).fold(null(), |a, _| {
                [
                    (String::from_utf8("a"), leaves()),
                    (String::from_utf8("b"), text("s")),
                    (String::from_utf8("c"), a),
                ]
                .to_object()
                .to_any()
            });
            drop([first, middle, last].to_array());
        });
    }

    /// Each block holds two deep values, so a block is come back to and
    /// left again.
    #[test]
    fn two_deep_children() {
        small_stack(|| {
            let depth = DEPTH / 100;
            drop((0..100).fold(null(), |a, _| {
                [
                    nested_arrays(depth, null()),
                    a,
                    nested_objects(depth, null()),
                ]
                .to_array()
                .to_any()
            }));
        });
    }

    /// A value kept elsewhere is given up once by each block that holds it
    /// and is not emptied.
    #[test]
    fn shared() {
        small_stack(|| {
            let shared = nested_arrays(DEPTH, text("kept"));
            let count = || {
                // SAFETY: `shared` is a counted array, alive here.
                unsafe { references(shared.internal().ptr()) }
            };
            let holder = (0..DEPTH).fold(null(), |a, _| {
                [shared.clone(), a, shared.clone()].to_array().to_any()
            });
            assert_eq!(count(), 1 + 2 * DEPTH);
            drop(holder);
            assert_eq!(count(), 1);
            drop(shared);
        });
    }
}
