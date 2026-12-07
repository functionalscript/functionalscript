use super::Any;
use crate::vm::Unpacked;

pub trait ToAny {
    fn to_any(self) -> Any
    where
        Self: Into<Unpacked>,
    {
        let unpacked: Unpacked = self.into();
        Any(unpacked)
    }
}

impl<T> ToAny for T {}
