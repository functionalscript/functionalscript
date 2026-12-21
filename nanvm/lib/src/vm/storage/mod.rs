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
/// same function, and frees the block. No block is read as owners to be
/// dropped: the values it holds are let go of as the bytes they are.
///
/// # Safety
///
/// If `v` is counted, its block is live and the caller gives up one
/// reference to it.
#[inline]
pub(super) unsafe fn internal_drop(v: Internal) {
    if v.is_dyn() {
        // SAFETY: by the caller's contract.
        unsafe { release(v) };
    }
}

/// Out of line: a value's last use is in thousands of places of compiled
/// code, and each of them holds one test and this call.
///
/// # Safety
///
/// `v` is counted, and the caller gives up one reference to its block.
#[inline(never)]
unsafe fn release(v: Internal) {
    // SAFETY: by the caller's contract, and a block nothing keeps is destroyed once.
    unsafe {
        if value::release(v.ptr()) {
            destroy(v);
        }
    }
}

/// Gives up the `count` values a counted block owns: the one place the
/// views a block holds are owners.
///
/// # Safety
///
/// `data` points at `count` values of a counted block that nothing keeps,
/// and nothing reads them again.
pub(super) unsafe fn release_values(data: *const u8, count: usize) {
    // SAFETY: by the caller's contract; each value was moved into the block
    // as an owner, and gives up its reference here.
    unsafe {
        for &item in core::slice::from_raw_parts(data.cast::<Internal>(), count) {
            internal_drop(item);
        }
    }
}

/// Drops the `count` values a block holds and frees it.
///
/// # Safety
///
/// `v` points at a counted block of `count` values that nothing keeps.
unsafe fn drop_values(v: Internal, count: usize) {
    // SAFETY: by the caller's contract.
    unsafe {
        release_values(v.ptr(), count);
        free(v.ptr(), count * size_of::<Internal>());
    }
}

/// Drops what the block of `v` holds and frees it.
///
/// # Safety
///
/// `v` is a counted value whose block nothing keeps any more.
unsafe fn destroy(v: Internal) {
    let len = v.len() as usize;
    // SAFETY: each type frees the block it lays out.
    unsafe {
        match v.type_() {
            Type::String => free(v.ptr(), len * size_of::<u16>()),
            Type::BigInt => free(v.ptr(), len * size_of::<u64>()),
            Type::Array => drop_values(v, len),
            Type::Object => drop_values(v, len * 2),
            Type::Function => function::destroy(v),
            Type::Undefined | Type::Null | Type::Boolean | Type::Number => {
                unreachable!("a scalar points at no block")
            }
        }
    }
}
