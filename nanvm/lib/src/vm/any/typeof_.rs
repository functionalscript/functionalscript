use crate::vm::{Any, Nullish};

impl Any {
    /// `typeof`. Not a `core::ops` trait — Rust has no unary operator to
    /// spell it with — so this is a plain method, the same as `unary_plus`.
    /// Named `typeof_`, not `type_of`: `typeof` is itself a reserved word, and
    /// a trailing underscore — the convention FJS and JS both use for this —
    /// resolves the collision while keeping the name recognizable. Never
    /// throws, but stays a `Result` to match every other operator's shape.
    /// <https://tc39.es/ecma262/#sec-typeof-operator>
    pub fn typeof_(&self) -> Result<Any, Any> {
        let tag = match self {
            Any::Nullish(Nullish::Undefined) => "undefined",
            Any::Boolean(_) => "boolean",
            Any::Number(_) => "number",
            Any::String(_) => "string",
            Any::BigInt(_) => "bigint",
            // `null` is famously an object in JavaScript's `typeof`.
            Any::Nullish(Nullish::Null) | Any::Object(_) | Any::Array(_) => "object",
            Any::Function(_) => "function",
        };
        Ok(tag.into())
    }
}
