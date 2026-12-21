use super::Array;

use crate::vm::Function;

impl Array {
    /// `Array.prototype.find(f)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.find>): the first element
    /// whose callback answers truthy, or `undefined`.
    pub(crate) fn find<'a>(&'a self, f: &Function) -> crate::vm::VAny<'a> {
        self.element(self.find_index(f))
    }

    /// `Array.prototype.findLast(f)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.findlast>): the last
    /// element whose callback answers truthy, visiting from the end, or
    /// `undefined`.
    pub(crate) fn find_last<'a>(&'a self, f: &Function) -> crate::vm::VAny<'a> {
        self.element(self.find_last_index(f))
    }

    /// The element a search found, or `undefined`.
    fn element<'a>(&'a self, i: Option<u32>) -> crate::vm::VAny<'a> {
        i.map_or(crate::vm::view::UNDEFINED, |i| self.item(i))
    }
}
