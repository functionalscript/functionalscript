use std::borrow::Cow;

use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Array},
};

/// Borrowed argument or capture slots. A reader that only looks at a slot
/// has it lent; one that keeps the value reads it.
#[derive(Clone, Copy)]
pub enum Values<'a> {
    Slice(&'a [Any]),
    Refs(&'a [&'a Any]),
    Receiver(&'a Any, &'a [Any]),
    Array(&'a Array),
}

impl<'a> Values<'a> {
    pub fn len(self) -> usize {
        match self {
            Self::Slice(items) => items.len(),
            Self::Refs(items) => items.len(),
            Self::Receiver(_, items) => 1 + items.len(),
            Self::Array(array) => array.length() as usize,
        }
    }

    pub fn is_empty(self) -> bool {
        self.len() == 0
    }

    pub fn get(self, index: usize) -> Option<Any> {
        (index < self.len()).then(|| self.item(index))
    }

    /// Lend the selected slot. A static array holds descriptors and no
    /// value to lend, so it loads the selected one. Panics if the index is
    /// out of bounds.
    pub fn lend(self, index: usize) -> Cow<'a, Any> {
        match self {
            Self::Slice(items) => Cow::Borrowed(&items[index]),
            Self::Refs(items) => Cow::Borrowed(items[index]),
            Self::Receiver(receiver, _) if index == 0 => Cow::Borrowed(receiver),
            Self::Receiver(_, items) => Cow::Borrowed(&items[index - 1]),
            Self::Array(array) => {
                array.lend(u32::try_from(index).expect("array index out of bounds"))
            }
        }
    }

    /// Read the selected slot. Panics if the index is out of bounds.
    pub fn item(self, index: usize) -> Any {
        self.lend(index).into_owned()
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
