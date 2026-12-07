mod debug;
mod default;
mod from;
mod into_iterator;
mod sized_index;
mod try_from;

pub use sized_index::ContainerWrapper;

use crate::vm::Unpacked;

/// Convert a borrowed primitive or numeric value for shared formatting.
fn unpack<T: Clone + Into<Unpacked>>(value: &T) -> Unpacked {
    value.clone().into()
}
