use super::String;
use crate::vm::{Any, internal::IContainer};

pub trait ToString {
    fn try_to_string(self) -> Result<String, Any>
    where
        Self: Sized + IntoIterator<Item = Result<u16, Any>>,
    {
        Ok(String(crate::vm::storage::String::new((), self)?))
    }
    fn to_string(self) -> String
    where
        Self: Sized + IntoIterator<Item = u16>,
    {
        self.into_iter().map(Ok).try_to_string().unwrap()
    }
}

impl<T> ToString for T {}
