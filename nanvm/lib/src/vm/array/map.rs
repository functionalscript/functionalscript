use super::Array;
use crate::{
    common::sized_index::SizedIndex,
    vm::{Function, IVm, ToArray},
};

impl<A: IVm> Array<A> {
    /// `Array.prototype.map(f)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.map>): a new array of the
    /// callback's results in order. The first throw stops the iteration.
    pub(crate) fn map(&self, f: &Function<A>) -> Array<A> {
        (0..self.length()).map(|i| self.visit(f, i)).to_array()
    }
}
