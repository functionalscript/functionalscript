use core::ops::Not;

use crate::vm::{Any, IVm, ToAny};

/// `!`. Coerces via `ToBoolean` and negates. Never throws.
/// <https://tc39.es/ecma262/#sec-logical-not-operator>
impl<A: IVm> Not for Any<A> {
    type Output = Self;
    fn not(self) -> Self::Output {
        (!self.to_boolean()).to_any()
    }
}
