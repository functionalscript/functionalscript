use super::String;
use crate::vm::internal::IContainer;

pub trait ToString {
    fn to_string(self) -> String
    where
        Self: Sized + IntoIterator<Item = u16>,
    {
        String(crate::vm::storage::String::new_ok((), self))
    }
}

impl<T> ToString for T {}
