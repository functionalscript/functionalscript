use crate::vm::{Any, IVm};

impl<A: IVm> Any<A> {
    /// `?:`. Not a `core::ops` trait — Rust has no operator for a ternary
    /// conditional (`if`/`else` takes a `bool`, not an `Any<A>`) — so this
    /// is a plain method over the native VM's values.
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
        if self.to_boolean() {
            consequent()
        } else {
            alternate()
        }
    }
}
