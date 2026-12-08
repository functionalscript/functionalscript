use core::ops::Not;

use crate::vm::{Any, ToAny};

/// `!`. Coerces via `ToBoolean` and negates. Never throws — `ToBoolean`
/// itself cannot fail — but stays a `Result` to match every other
/// operator's shape.
/// <https://tc39.es/ecma262/#sec-logical-not-operator>
impl Not for Any {
    type Output = Result<Any, Any>;
    fn not(self) -> Self::Output {
        !&self
    }
}

impl Not for &Any {
    type Output = Result<Any, Any>;
    fn not(self) -> Self::Output {
        Ok((!self.to_boolean()).to_any())
    }
}
