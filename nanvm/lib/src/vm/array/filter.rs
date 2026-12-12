use super::Array;
use crate::{
    common::sized_index::SizedIndex,
    vm::{Function, IVm, ToArray},
};

impl<A: IVm> Array<A> {
    /// `Array.prototype.filter(f)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.filter>): a new array of the
    /// elements whose callback answers truthy, in order.
    pub(crate) fn filter(&self, f: &Function<A>) -> Array<A> {
        (0..self.length())
            .filter(|&i| self.visit(f, i).to_boolean())
            .map(|i| self[i].clone())
            .to_array()
    }
}
