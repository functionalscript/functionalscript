use super::Array;
use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Function, IVm, internal::IContainer},
};

impl<A: IVm> Array<A> {
    /// Map the elements into a fresh array in callback order. The first
    /// callback error stops collection and is returned to the caller.
    pub(crate) fn map(&self, callback: Any<A>) -> Result<Self, Any<A>> {
        let callback = Function::try_from(callback)
            .map_err(|_| Any::from("Array.prototype.map: not a function"))?;
        let mut items = Vec::new();
        items
            .try_reserve_exact(self.length() as usize)
            .map_err(|_| crate::vm::error::array_too_long())?;
        for index in 0..self.length() {
            items.push(self.visit(&callback, index)?);
        }
        Ok(Self(A::InternalArray::from_vec((), items)))
    }
}
