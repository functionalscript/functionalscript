use super::Array;
use crate::common::sized_index::SizedIndex;
use crate::vm::{Any, Function};

impl Array {
    /// `Array.prototype.find(f)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.find>): the first element
    /// whose callback answers truthy, or `undefined`.
    pub(crate) fn find(&self, f: &Function) -> Result<Any, Any> {
        Ok(self.element(self.find_index(f)?))
    }

    /// `Array.prototype.findLast(f)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.findlast>): the last
    /// element whose callback answers truthy, visiting from the end, or
    /// `undefined`.
    pub(crate) fn find_last(&self, f: &Function) -> Result<Any, Any> {
        Ok(self.element(self.find_last_index(f)?))
    }

    /// The element a search found, or `undefined`.
    fn element(&self, i: Option<u32>) -> Any {
        i.map_or_else(Any::undefined, |i| self.item(i))
    }
}
