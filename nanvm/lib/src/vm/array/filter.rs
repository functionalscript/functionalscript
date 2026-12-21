use super::Array;
use crate::{
    common::sized_index::SizedIndex,
    vm::{Function, ToArray},
};

impl Array {
    /// `Array.prototype.filter(f)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.filter>): a new array of the
    /// elements whose callback answers truthy, in order.
    pub(crate) fn filter(&self, f: &Function) -> Array {
        (0..self.length())
            .filter(|&i| self.visit(f, i).view().to_boolean())
            .map(|i| self.item(i).to_any())
            .to_array()
    }
}
