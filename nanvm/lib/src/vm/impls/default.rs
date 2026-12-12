use core::iter::empty;

use crate::vm::{Array, Object, String, ToArray, ToObject, known_strings};

impl Default for Array {
    fn default() -> Self {
        empty().to_array()
    }
}

impl Default for Object {
    fn default() -> Self {
        empty().to_object()
    }
}

impl Default for String {
    fn default() -> Self {
        Self::from_static(&known_strings::EMPTY)
    }
}
