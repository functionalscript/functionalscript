use super::Array;
use crate::vm::{Any, internal::IContainer};

pub trait ToArray {
    fn to_array(self) -> Array
    where
        Self: Sized + IntoIterator<Item = Any>,
    {
        Array(crate::vm::storage::Array::new_ok((), self))
    }
}

impl<T> ToArray for T {}
