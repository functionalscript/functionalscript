use crate::vm::Ref;
use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any, String, ToAny, ViewAny, known_strings,
        member_access::{is_length, string_to_index},
        throw,
    },
};

impl ViewAny<'_> {
    /// FunctionalScript `key in self` tests an own entry, plus the
    /// non-enumerable `length` of an array or function. The key is a
    /// string literal and the property's value is never read.
    pub fn in_(self, key: &String) -> Any {
        match self.unpack_ref() {
            Ref::Object(object) => object.has_own_property(key),
            Ref::Array(array) => {
                is_length(key) || string_to_index(key).is_some_and(|i| i < array.length())
            }
            Ref::Function(_) => is_length(key),
            _ => throw(String::from_static(&known_strings::IN_NOT_OBJECT).into()),
        }
        .to_any()
    }
}
