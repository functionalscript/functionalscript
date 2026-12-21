use crate::vm::{Object, Property};

impl Object {
    pub fn length(&self) -> u32 {
        self.0.length()
    }
    pub fn is_empty(&self) -> bool {
        self.length() == 0
    }
    pub(crate) fn key_at(&self, index: u32) -> crate::vm::String {
        self.0.key_at(index)
    }
    pub(super) fn value_at(&self, index: u32) -> crate::vm::VAny<'_> {
        self.0.value_at(index)
    }
    /// Returns an owned property and panics if the index is out of bounds.
    pub fn property_at(&self, index: u32) -> Property {
        self.0.property_at(index)
    }
}
