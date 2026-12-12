use super::String;
use crate::vm::{IVm, internal::IContainer};

pub trait ToString {
    fn to_string<A: IVm>(self) -> String<A>
    where
        Self: Sized + IntoIterator<Item = u16>,
    {
        String(A::InternalString::new_ok((), self))
    }
}

impl<T> ToString for T {}
