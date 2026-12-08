use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Array},
};

/// Borrowed argument or capture slots. Reading one slot returns its value.
#[derive(Clone, Copy)]
pub enum Values<'a> {
    Slice(&'a [Any]),
    Array(&'a Array),
}

impl<'a> Values<'a> {
    pub fn len(self) -> usize {
        match self {
            Self::Slice(items) => items.len(),
            Self::Array(array) => array.length() as usize,
        }
    }

    pub fn is_empty(self) -> bool {
        self.len() == 0
    }

    pub fn get(self, index: usize) -> Option<Any> {
        (index < self.len()).then(|| self.item(index))
    }

    /// Read the selected slot. Panics if the index is out of bounds.
    pub fn item(self, index: usize) -> Any {
        match self {
            Self::Slice(items) => items[index].clone(),
            Self::Array(array) => {
                array.item(u32::try_from(index).expect("array index out of bounds"))
            }
        }
    }

    pub fn iter(self) -> impl ExactSizeIterator<Item = Any> + 'a {
        self.skip(0)
    }

    /// Load the tail on demand. Slots before `start` are never read.
    pub fn skip(self, start: usize) -> impl ExactSizeIterator<Item = Any> + 'a {
        (start..self.len()).map(move |i| self.item(i))
    }
}

impl<'a> From<&'a Array> for Values<'a> {
    fn from(array: &'a Array) -> Self {
        Self::Array(array)
    }
}

impl<'a> From<&'a [Any]> for Values<'a> {
    fn from(items: &'a [Any]) -> Self {
        Self::Slice(items)
    }
}

impl<'a, const N: usize> From<&'a [Any; N]> for Values<'a> {
    fn from(items: &'a [Any; N]) -> Self {
        Self::Slice(items)
    }
}
