use crate::vm::{Any, ViewAny};

impl Any {
    /// `&&`. Not a `core::ops` trait — Rust's own `&&` takes `bool` operands
    /// and short-circuits on `bool`, neither of which fits an operator over
    /// an `Any` — so this is a plain method, the same as `unary_plus`.
    ///
    /// Returns `self` unchanged if it coerces to `false` via `ToBoolean`,
    /// otherwise establishes `rhs` and returns its value. `rhs` is a thunk
    /// because JavaScript establishes the right operand only when the left
    /// decides nothing: `false && (1n / 0n)` is `false`, not a throw. A
    /// by-value operand would already have been established by the caller,
    /// which is why the signature, not the caller, carries the laziness —
    /// generated code cannot spell the eager call at all. `FnOnce`, since
    /// the operand is established at most once.
    /// <https://tc39.es/ecma262/#sec-binary-logical-operators>
    pub fn logical_and(self, rhs: impl FnOnce() -> Self) -> Self {
        if self.view().to_boolean() {
            rhs()
        } else {
            self
        }
    }
}

impl ViewAny<'_> {
    /// JavaScript `&&` with an owned result. Keep the left value only if selected.
    pub fn logical_and(self, rhs: impl FnOnce() -> Any) -> Any {
        if self.to_boolean() {
            rhs()
        } else {
            self.to_any()
        }
    }

    /// Both alternatives lend their value for the lifetime of the result.
    pub fn logical_and_view(self, rhs: impl FnOnce() -> Self) -> Self {
        if self.to_boolean() { rhs() } else { self }
    }
}
