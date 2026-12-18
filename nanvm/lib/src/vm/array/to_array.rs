use super::Array;
use crate::vm::Any;

pub trait ToArray {
    fn to_array(self) -> Array
    where
        Self: Sized + IntoIterator<Item = Any>,
    {
        Array(crate::vm::storage::Array::from_items(self))
    }
}

impl<T> ToArray for T {}
