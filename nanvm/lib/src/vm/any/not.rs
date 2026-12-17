use core::ops::Not;

use crate::vm::{Any, ToAny, ViewAny};

/// `!`. Coerces via `ToBoolean` and negates. Never throws.
/// <https://tc39.es/ecma262/#sec-logical-not-operator>
impl Not for Any {
    type Output = Any;
    #[inline]
    fn not(self) -> Self::Output {
        !self.view()
    }
}

impl Not for ViewAny<'_> {
    type Output = Any;
    #[inline]
    fn not(self) -> Self::Output {
        (!self.to_boolean()).to_any()
    }
}
