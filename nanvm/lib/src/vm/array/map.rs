use super::Array;
use crate::vm::String;
use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Function},
};

impl Array {
    /// Map the elements into a fresh array in callback order. The first
    /// callback error stops collection and is returned to the caller.
    pub(crate) fn map(&self, callback: Any) -> Result<Self, Any> {
        let callback = Function::try_from(callback).map_err(|_| {
            Any::from(String::from_static(
                &crate::vm::known_strings::MAP_NOT_FUNCTION,
            ))
        })?;
        let mut items = Vec::new();
        items
            .try_reserve_exact(self.length() as usize)
            .map_err(|_| crate::vm::error::array_too_long())?;
        for index in 0..self.length() {
            items.push(self.visit(&callback, index)?);
        }
        Ok(Self(crate::vm::storage::Array::Owned(items.into())))
    }
}
