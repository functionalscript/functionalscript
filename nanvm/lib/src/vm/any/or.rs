use crate::vm::{Any, ViewAny};

impl Any {
    /// `||`. Not a `core::ops` trait, for the same reason as `logical_and`,
    /// and `rhs` is a thunk for the same reason: the right operand is
    /// established only if `self` coerces to `false` via `ToBoolean`.
    ///
    /// Returns `self` unchanged if it coerces to `true`, otherwise
    /// establishes `rhs` and returns its value.
    /// <https://tc39.es/ecma262/#sec-binary-logical-operators>
    pub fn logical_or(self, rhs: impl FnOnce() -> Self) -> Self {
        if self.view().to_boolean() {
            self
        } else {
            rhs()
        }
    }
}

impl ViewAny<'_> {
    /// JavaScript `||` with an owned result. Keep the left value only if selected.
    pub fn logical_or(self, rhs: impl FnOnce() -> Any) -> Any {
        if !self.to_boolean() {
            rhs()
        } else {
            self.to_any()
        }
    }

    /// Both alternatives lend their value for the lifetime of the result.
    pub fn logical_or_view(self, rhs: impl FnOnce() -> Self) -> Self {
        if !self.to_boolean() { rhs() } else { self }
    }
}
