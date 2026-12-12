use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any, String, ToAny, known_strings,
        member_access::{LENGTH, string_to_index},
    },
};

impl Any {
    /// FunctionalScript `key in self` tests an own entry, plus the
    /// non-enumerable `length` of an array or function. The key is a
    /// string literal and the property's value is never read.
    pub fn in_(&self, key: &String) -> Result<Self, Self> {
        Ok(match self {
            Self::Object(object) => object.has_own_property(key),
            Self::Array(array) => {
                key.is_str(LENGTH) || string_to_index(key).is_some_and(|i| i < array.length())
            }
            Self::Function(_) => key.is_str(LENGTH),
            _ => return Err(String::from_static(&known_strings::IN_NOT_OBJECT).into()),
        }
        .to_any())
    }
}
