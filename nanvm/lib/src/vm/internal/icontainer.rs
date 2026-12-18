use core::fmt::Debug;

use crate::common::sized_index::SizedIndex;

use super::IComplex;

/// Storage for the code units of a string or the magnitude words of a bigint.
pub trait IContainer: IComplex {
    // types
    type Header: PartialEq + Clone;
    type Item: Debug + Clone;
    type Items: ?Sized + SizedIndex<usize, Output = Self::Item>;

    // functions
    fn new<E>(
        header: Self::Header,
        i: impl IntoIterator<Item = Result<Self::Item, E>>,
    ) -> Result<Self, E>;
    fn header(&self) -> &Self::Header;
    fn items(&self) -> &Self::Items;

    /// Whether this is a literal of the program: a string or bigint constant
    /// that points at units the program holds in a `static`. A program
    /// declares each literal once, and the values of separately generated
    /// programs never meet, so for two literals `ptr_eq` agrees with value
    /// equality. Two statics that hold the same units compare as different.
    fn is_literal(&self) -> bool {
        false
    }

    /// Pointer identity decides value equality between two literals.
    fn literal_eq(&self, other: &Self) -> Option<bool> {
        (self.is_literal() && other.is_literal()).then(|| self.ptr_eq(other))
    }

    // extensions

    fn new_ok(header: Self::Header, i: impl IntoIterator<Item = Self::Item>) -> Self {
        Self::new::<()>(header, i.into_iter().map(Ok)).unwrap()
    }

    /// A container of the items in `items`, which a VM may take over with
    /// no copy of each item, where [`new`](Self::new) collects an iterator.
    fn from_vec(header: Self::Header, items: Vec<Self::Item>) -> Self {
        Self::new_ok(header, items)
    }

    /// The items of `self` and then of `other`, in a new container of this
    /// header: each read once from its container's items, into a buffer of
    /// their total length.
    fn concat(&self, other: &Self) -> Self {
        let a = self.items();
        let b = other.items();
        let mut items = Vec::with_capacity(a.length() + b.length());
        items.extend((0..a.length()).map(|i| a.item(i)));
        items.extend((0..b.length()).map(|i| b.item(i)));
        Self::from_vec(self.header().clone(), items)
    }

    fn items_eq(&self, b: &Self) -> bool
    where
        Self::Header: PartialEq,
        Self::Item: PartialEq,
    {
        if self.header() != b.header() {
            return false;
        }
        let a = self.items();
        let b = b.items();
        let len = a.length();
        if len != b.length() {
            return false;
        }
        for i in 0..len {
            if a.item(i) != b.item(i) {
                return false;
            }
        }
        true
    }
}
