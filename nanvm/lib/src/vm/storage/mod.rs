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
/// only [`release_values`] acts on.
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
            destroy_array(v);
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
            destroy_object(v);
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
            destroy_function(v);
        }
    }
}

/// Frees the block of `v` and lets go of what it holds, by its type. Each
/// arm ends in a call that takes this function's place on the stack, so a
/// value nested in another takes one frame for each level.
///
/// # Safety
///
/// `v` is a counted value whose block nothing keeps any more.
#[inline(never)]
unsafe fn destroy(v: Internal) {
    // SAFETY: by the caller's contract; each type frees the block it lays out.
    unsafe {
        match v.type_() {
            Type::String => free_block(v.ptr(), v.len() as usize * size_of::<u16>()),
            Type::BigInt => free_block(v.ptr(), v.len() as usize * size_of::<u64>()),
            Type::Array => destroy_array(v),
            Type::Object => destroy_object(v),
            Type::Function => destroy_function(v),
            Type::Undefined | Type::Null | Type::Boolean | Type::Number => {
                unreachable!("a scalar points at no block")
            }
        }
    }
}

/// Lets go of the `count` values at `data`, each of any type, and frees
/// the block of `bytes` they are the start of. Each value was moved into
/// the block as an owner and gives up its reference here.
///
/// # Safety
///
/// `data` is a counted block of `bytes` that nothing keeps, and starts
/// with `count` values.
#[inline]
unsafe fn destroy_values(data: *const u8, count: usize, bytes: usize) {
    // SAFETY: by the caller's contract.
    unsafe {
        for &item in core::slice::from_raw_parts(data.cast::<Internal>(), count) {
            internal_drop(item);
        }
        free_block(data, bytes);
    }
}

/// # Safety
///
/// `v` is a counted array whose block nothing keeps any more.
#[inline(never)]
unsafe fn destroy_array(v: Internal) {
    let len = v.len() as usize;
    // SAFETY: an array's block is its `len` items.
    unsafe { destroy_values(v.ptr(), len, len * size_of::<Internal>()) }
}

/// A key is a string, so it is let go of in line, with no type to find
/// and nothing to nest; only a value can be another block.
///
/// # Safety
///
/// `v` is a counted object whose block nothing keeps any more.
#[inline(never)]
unsafe fn destroy_object(v: Internal) {
    let len = v.len() as usize;
    // SAFETY: an object's block is its `len` slots, a key and a value each.
    unsafe {
        let slots = v.items::<[Internal; 2]>(len);
        // Values and then keys: each loop makes one kind of call, which
        // keeps one thing fewer in a frame each level of nesting has.
        for slot in slots {
            internal_drop(slot[1]);
        }
        for slot in slots {
            drop_string(slot[0]);
        }
        free_block(v.ptr(), len * size_of::<[Internal; 2]>());
    }
}

/// # Safety
///
/// `v` is a counted function whose block nothing keeps any more.
#[inline(never)]
unsafe fn destroy_function(v: Internal) {
    // SAFETY: a function's block starts with its `len` captured values.
    unsafe { destroy_values(v.ptr(), v.len() as usize, function::drop_members(v)) }
}

/// Frees a block, out of line and last: the check of its layout would
/// otherwise take room in every frame that lets go of a block's values,
/// which a deeply nested value has one of for each level.
///
/// # Safety
///
/// As [`free`].
#[inline(never)]
unsafe fn free_block(data: *const u8, bytes: usize) {
    // SAFETY: by the caller's contract.
    unsafe { free(data, bytes) }
}
