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
    Any, function,
    internal::value::{Internal, Type, free},
};

/// Drops the `count` values a block holds and frees it.
///
/// # Safety
///
/// `v` points at a counted block of `count` values that nothing keeps.
unsafe fn drop_values(v: Internal, count: usize) {
    // SAFETY: by the caller's contract.
    unsafe {
        core::ptr::drop_in_place(core::ptr::slice_from_raw_parts_mut(
            v.ptr().cast_mut().cast::<Any>(),
            count,
        ));
        free(v.ptr(), count * size_of::<Any>());
    }
}

/// Drops what the block of `v` holds and frees it.
///
/// # Safety
///
/// `v` is a counted value whose block nothing keeps any more.
#[inline(never)]
pub(super) unsafe fn destroy(v: Internal) {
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
