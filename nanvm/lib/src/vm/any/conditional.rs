use crate::vm::Any;

impl Any {
    /// `?:`. Not a `core::ops` trait — Rust has no operator for a ternary
    /// conditional (`if`/`else` takes a `bool`, not an `Any`) — so this
    /// is a plain method, the same as `logical_and`/`logical_or`.
    ///
    /// Coerces `self` via `ToBoolean`, establishes the arm that selects —
    /// `consequent` or `alternate` — and returns its value. The arms are
    /// thunks because JavaScript establishes exactly one of them:
    /// `true ? 1 : (1n / 0n)` is `1`, not a throw. `FnOnce`, since an arm is
    /// established at most once. A throw in the selected arm propagates.
    /// <https://tc39.es/ecma262/#sec-conditional-operator>
    pub fn conditional(
        self,
        consequent: impl FnOnce() -> Self,
        alternate: impl FnOnce() -> Self,
    ) -> Self {
        if self.view().to_boolean() {
            consequent()
        } else {
            alternate()
        }
    }
}
