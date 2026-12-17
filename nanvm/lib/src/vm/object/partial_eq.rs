use crate::vm::{IComplex, Object};

impl PartialEq for Object {
    fn eq(&self, other: &Self) -> bool {
        self.0.ptr_eq(&other.0)
    }
}

impl Object {
    /// The number of this value's identity, [`IComplex::address`].
    pub(crate) fn address(&self) -> usize {
        self.0.address()
    }
}
