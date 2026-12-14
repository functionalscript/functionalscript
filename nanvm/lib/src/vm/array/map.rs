use super::Array;
use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Function, String, error, known_strings, storage, throw},
};

impl Array {
    /// Map the elements into a fresh array in callback order.
    /// The first throw stops the iteration.
    pub(crate) fn map(&self, callback: Any) -> Self {
        let callback = Function::try_from(callback).unwrap_or_else(|_| {
            throw(String::from_static(&known_strings::MAP_NOT_FUNCTION).into())
        });
        let mut items = Vec::new();
        if items.try_reserve_exact(self.length() as usize).is_err() {
            throw(error::array_too_long());
        }
        for index in 0..self.length() {
            items.push(self.visit(&callback, index));
        }
        Self(storage::Array::Owned(items.into()))
    }
}
