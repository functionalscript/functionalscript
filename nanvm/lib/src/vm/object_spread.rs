use core::iter::{Enumerate, FusedIterator};

use crate::{
    common::index_iter::IndexIter,
    vm::{Any, Array, OwnEntries, String, ToAny},
};

/// What [`Any::object_spread`] returns: the entries `{...v}` copies, each a
/// key and its value, in `[[OwnPropertyKeys]]` order. The object side's
/// counterpart of [`IteratorRecord`](crate::vm::IteratorRecord), and like
/// it a Rust iterator, never a VM value.
///
/// Copying cannot fail, and neither can creating one: an object spread of
/// any value is defined, a value with no own enumerable properties giving
/// none.
///
/// ```
/// use nanvm_lib::vm::{Any, Nullish, ToAny, ToArray};
/// fn spread() {
///     let a: Any = [nanvm_lib::vm::String::from_utf8("x").to_any()].to_array().to_any();
///     assert_eq!(a.object_spread().count(), 1);
///     let s: Any = nanvm_lib::vm::String::from_utf8("😀").into();
///     assert_eq!(s.object_spread().count(), 2);
///     assert_eq!(Nullish::Null.to_any().object_spread().count(), 0);
/// }
/// spread();
/// ```
pub enum ObjectSpread {
    /// An object's entries, the deduplicated, ordered view
    /// [`Object::own_entries`](crate::vm::Object::own_entries) visits in order.
    Object(OwnEntries),
    /// An array's elements keyed by index: `"0"`, `"1"`, … `length` is not
    /// enumerable.
    Array(Enumerate<IndexIter<u32, Array>>),
    /// A string's code units keyed by index, each a one-unit string: a
    /// surrogate pair is two entries, as `{...'😀'}` is in JavaScript.
    String(Enumerate<IndexIter<u32, String>>),
    /// Every other value: no own enumerable properties.
    Empty,
}

/// The key of index `i`, as JavaScript's `ToString(i)` spells it.
fn index_key(i: usize) -> String {
    crate::vm::String::from_utf8(i.to_string().as_str())
}

impl Iterator for ObjectSpread {
    type Item = (String, Any);

    fn next(&mut self) -> Option<(String, Any)> {
        self.nth(0)
    }

    fn nth(&mut self, n: usize) -> Option<(String, Any)> {
        match self {
            ObjectSpread::Object(entries) => entries.nth(n),
            ObjectSpread::Array(elements) => elements.nth(n).map(|(i, v)| (index_key(i), v)),
            ObjectSpread::String(units) => units
                .nth(n)
                .map(|(i, u)| (index_key(i), String::of_unit(u).to_any())),
            ObjectSpread::Empty => None,
        }
    }

    fn last(mut self) -> Option<Self::Item> {
        let offset = self.len().checked_sub(1)?;
        self.nth(offset)
    }

    fn count(self) -> usize {
        self.len()
    }

    /// Exact for every variant.
    fn size_hint(&self) -> (usize, Option<usize>) {
        let left = match self {
            ObjectSpread::Object(entries) => entries.len(),
            ObjectSpread::Array(elements) => elements.len(),
            ObjectSpread::String(units) => units.len(),
            ObjectSpread::Empty => 0,
        };
        (left, Some(left))
    }
}

impl ExactSizeIterator for ObjectSpread {}

impl FusedIterator for ObjectSpread {}
