mod argument;
mod at;
pub(crate) mod callback;
pub(crate) mod create;
mod every;
mod filter;
mod find;
mod find_index;
mod find_last_index;
mod flat;
mod includes;
mod index;
mod index_of;
mod join;
mod last_index_of;
mod map;
mod member_access;
mod partial_eq;
mod reduce;
mod rest;
mod slice;
mod some;
mod to_reversed;
mod to_sorted;
mod to_spliced;
mod with;

pub mod to_array;

/// An immutable array of VM values.
///
/// ```
/// use nanvm_lib::{
///     common::sized_index::SizedIndex,
///     vm::{Any, Array, ToAny, ToArray},
/// };
///
/// let a: Array = [1.0.to_any(), true.to_any()].to_array();
/// assert_eq!(a.length(), 2);
/// assert_eq!(*a.item(0), 1.0.to_any());
/// assert_eq!(*a.item(1), true.to_any());
/// let value: Any = a.clone().to_any();
/// assert_eq!(Array::try_from(value).unwrap(), a);
/// let another: Array = [1.0.to_any(), true.to_any()].to_array();
/// assert_ne!(a, another);
/// let empty: Array = Array::default();
/// assert_ne!(empty, [].to_array());
/// ```
#[derive(Clone)]
#[repr(transparent)]
pub struct Array(crate::vm::storage::Array);

// SAFETY: transparent over the storage array, itself transparent over an `Any` that is an array.
unsafe impl crate::vm::any::Typed for Array {
    const TYPE: crate::vm::internal::value::Type = crate::vm::internal::value::Type::Array;
}

impl Array {
    pub(crate) fn with_slice<R>(&self, f: impl FnOnce(&[crate::vm::Any]) -> R) -> R {
        f(self.as_slice())
    }

    /// The items, where the array holds them.
    pub fn as_slice(&self) -> &[crate::vm::Any] {
        self.0.as_slice()
    }

    pub fn from_slice(items: &[crate::vm::Any]) -> Self {
        Self(crate::vm::storage::Array::from_items(items.iter().cloned()))
    }

    /// The receiver as a value, for callbacks that can inspect the array.
    pub fn view(&self) -> crate::vm::ViewAny<'_> {
        self.0.view()
    }

    /// Inspect one element. Panics if the index is out of bounds.
    pub fn with_item<R>(&self, index: u32, f: impl FnOnce(&crate::vm::Any) -> R) -> R {
        f(&self.item(index))
    }

    /// Lend one element for as long as the array is borrowed. Panics if the
    /// index is out of bounds.
    pub fn item<'a>(&'a self, index: u32) -> crate::vm::VAny<'a> {
        self.0.lend(index)
    }

    pub const fn from_static<const N: usize>(value: &'static crate::vm::StaticArray<N>) -> Self {
        Self(crate::vm::storage::Array::constant(
            crate::vm::StaticAny::array(value),
        ))
    }
}
