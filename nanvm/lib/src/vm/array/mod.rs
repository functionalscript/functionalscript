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
/// assert_eq!(a[0], 1.0.to_any());
/// assert_eq!(a[1], true.to_any());
/// let value: Any = a.clone().to_any();
/// assert_eq!(Array::try_from(value).unwrap(), a);
/// let another: Array = [1.0.to_any(), true.to_any()].to_array();
/// assert_ne!(a, another);
/// let empty: Array = Array::default();
/// assert_ne!(empty, [].to_array());
/// ```
#[derive(Clone)]
pub struct Array(crate::vm::storage::Array);

impl Array {
    pub fn from_slice(items: &[crate::vm::Any]) -> Self {
        use crate::vm::IContainer;
        Self(crate::vm::storage::Array::from_vec((), items.to_vec()))
    }

    pub fn as_slice(&self) -> &[crate::vm::Any] {
        crate::vm::IContainer::items(&self.0)
    }

    pub fn from_static(value: &'static crate::vm::StaticArray) -> Self {
        Self(crate::vm::storage::Array::array(value))
    }
}
