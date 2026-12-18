use crate::vm::{Any, Array, ToArray, ViewAny};

/// Borrowed argument or capture slots: values seen where the caller, or the
/// closure, holds them. A reader that only looks at a slot has it lent; one
/// that keeps the value reads it.
#[derive(Clone, Copy)]
pub struct Values<'a>(&'a [ViewAny<'a>]);

impl<'a> Values<'a> {
    pub const fn new(slots: &'a [ViewAny<'a>]) -> Self {
        Self(slots)
    }

    pub const fn len(self) -> usize {
        self.0.len()
    }

    pub const fn is_empty(self) -> bool {
        self.0.is_empty()
    }

    pub fn get(self, index: usize) -> Option<Any> {
        self.0.get(index).map(|slot| slot.to_any())
    }

    /// Lend the selected slot. Panics if the index is out of bounds.
    pub fn lend(self, index: usize) -> ViewAny<'a> {
        self.0[index]
    }

    /// The selected slot seen where it is. Panics if the index is out of bounds.
    pub fn view(self, index: usize) -> ViewAny<'a> {
        self.0[index]
    }

    /// Read the selected slot. Panics if the index is out of bounds.
    pub fn item(self, index: usize) -> Any {
        self.0[index].to_any()
    }

    pub fn iter(self) -> impl ExactSizeIterator<Item = Any> + 'a {
        self.skip(0)
    }

    /// Read the tail. Slots before `start` are never read.
    pub fn skip(self, start: usize) -> impl ExactSizeIterator<Item = Any> + 'a {
        self.0[start.min(self.0.len())..]
            .iter()
            .map(|slot| slot.to_any())
    }

    /// The slots kept as an array of their own.
    pub fn to_array(self) -> Array {
        self.iter().to_array()
    }
}

impl<'a> From<&'a Array> for Values<'a> {
    fn from(array: &'a Array) -> Self {
        Self(ViewAny::slice(array.as_slice()))
    }
}

impl<'a> From<&'a [Any]> for Values<'a> {
    fn from(items: &'a [Any]) -> Self {
        Self(ViewAny::slice(items))
    }
}

impl<'a, const N: usize> From<&'a [Any; N]> for Values<'a> {
    fn from(items: &'a [Any; N]) -> Self {
        Self(ViewAny::slice(items))
    }
}
