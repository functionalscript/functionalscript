use core::ops::Index;

use crate::vm::{Any, Array, ContainerWrapper, IContainer};

impl Index<u32> for Array {
    type Output = Any;
    /// A reference, where [`SizedIndex::item`](crate::common::sized_index::SizedIndex::item)
    /// answers a clone. Currently panics if out of bounds.
    /// TODO: Future versions may change to return `Nullish::Undefined`.
    fn index(&self, index: u32) -> &Self::Output {
        &self.0.items()[index as usize]
    }
}

impl ContainerWrapper for Array {
    type Internal = crate::vm::storage::Array;
    fn internal(&self) -> &Self::Internal {
        &self.0
    }
}
