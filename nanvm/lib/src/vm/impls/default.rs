use core::iter::empty;

use crate::vm::{Array, Object, String, ToArray, ToObject, ToString};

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
        empty().to_string()
    }
}
