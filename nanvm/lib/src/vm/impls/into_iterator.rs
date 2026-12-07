use crate::{
    common::{index_iter::IndexIter, sized_index::SizedIndex},
    vm::{Any, Array, Object, Property, String},
};

type Iter<T> = IndexIter<u32, T>;

impl IntoIterator for Array {
    type Item = Any;
    type IntoIter = Iter<Array>;
    fn into_iter(self) -> Self::IntoIter {
        self.index_iter()
    }
}

pub struct ObjectIter {
    object: Object,
    indices: core::ops::Range<u32>,
}

impl Iterator for ObjectIter {
    type Item = Property;
    fn next(&mut self) -> Option<Self::Item> {
        self.nth(0)
    }
    fn nth(&mut self, n: usize) -> Option<Self::Item> {
        self.indices.nth(n).map(|i| self.object.property_at(i))
    }
    fn last(self) -> Option<Self::Item> {
        self.indices.last().map(|i| self.object.property_at(i))
    }
    fn count(self) -> usize {
        self.indices.len()
    }
    fn size_hint(&self) -> (usize, Option<usize>) {
        self.indices.size_hint()
    }
}

impl ExactSizeIterator for ObjectIter {}
impl core::iter::FusedIterator for ObjectIter {}

impl IntoIterator for Object {
    type Item = Property;
    type IntoIter = ObjectIter;
    fn into_iter(self) -> Self::IntoIter {
        ObjectIter {
            indices: 0..self.length(),
            object: self,
        }
    }
}

impl IntoIterator for String {
    type Item = u16;
    type IntoIter = Iter<String>;
    fn into_iter(self) -> Self::IntoIter {
        self.index_iter()
    }
}
