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

/// Lets go of a value by its bytes: what dropping an [`Any`] is. A constant
/// or a scalar has nothing to give up. A counted value gives up one
/// reference, and the last one lets go of what its block holds, by this
/// same function, and frees the block: [`destroy`].
///
/// The two tests are all a place where a value dies holds, here and in the
/// loop of `destroy`, so a block that is still kept costs no call.
///
/// # Safety
///
/// If `v` is counted, its block is live and the caller gives up one
/// reference to it.
#[inline]
pub(super) unsafe fn internal_drop(v: Internal) {
    // SAFETY: by the caller's contract; a block nothing keeps is destroyed once.
    unsafe {
        if v.is_dyn() && value::release(v.ptr()) {
            destroy(v);
        }
    }
}

/// Lets go of what the block of `v` holds and frees it. The values it
/// holds are let go of as the bytes they are, by [`internal_drop`], in one
/// loop for every type. A value nested in another therefore takes one
/// small frame of the stack for each level: nothing between two calls of
/// this function is a call of its own.
///
/// # Safety
///
/// `v` is a counted value whose block nothing keeps any more.
#[inline(never)]
unsafe fn destroy(v: Internal) {
    // SAFETY: by the caller's contract; the block is freed once, by the
    // layout its type gives it.
    unsafe {
        let len = v.len() as usize;
        // How many values the block holds, and its size.
        let (count, bytes) = match v.type_() {
            Type::String => (0, len * size_of::<u16>()),
            Type::BigInt => (0, len * size_of::<u64>()),
            Type::Array => (len, len * size_of::<Internal>()),
            Type::Object => (len * 2, len * 2 * size_of::<Internal>()),
            Type::Function => (len, function::drop_members(v)),
            Type::Undefined | Type::Null | Type::Boolean | Type::Number => {
                unreachable!("a scalar points at no block")
            }
        };
        // Each value was moved into the block as an owner, and gives up
        // its reference here: the one place the views a block holds are
        // owners.
        for &item in core::slice::from_raw_parts(v.ptr().cast::<Internal>(), count) {
            internal_drop(item);
        }
        free_block(v.ptr(), bytes);
    }
}

/// Frees a block, out of line and last: the check of its layout would
/// otherwise take room in every frame of [`destroy`], which a deeply
/// nested value has one of for each level.
///
/// # Safety
///
/// As [`free`].
#[inline(never)]
unsafe fn free_block(data: *const u8, bytes: usize) {
    // SAFETY: by the caller's contract.
    unsafe { free(data, bytes) }
}
