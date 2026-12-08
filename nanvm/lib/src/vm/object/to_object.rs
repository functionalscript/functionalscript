use super::Object;
use crate::vm::Property;

pub trait ToObject {
    fn to_object(self) -> Object
    where
        Self: Sized + IntoIterator<Item = Property>,
    {
        Object(crate::vm::storage::Object::from_properties(self))
    }
}

impl<T> ToObject for T {}
