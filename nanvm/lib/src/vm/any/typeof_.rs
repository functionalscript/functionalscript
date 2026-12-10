use crate::vm::{Any, Nullish, String, ToAny, known_strings};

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
            Any::Nullish(Nullish::Undefined) => &known_strings::UNDEFINED,
            Any::Boolean(_) => &known_strings::BOOLEAN,
            Any::Number(_) => &known_strings::NUMBER,
            Any::String(_) => &known_strings::STRING,
            Any::BigInt(_) => &known_strings::BIGINT,
            // `null` is famously an object in JavaScript's `typeof`.
            Any::Nullish(Nullish::Null) | Any::Object(_) | Any::Array(_) => &known_strings::OBJECT,
            Any::Function(_) => &known_strings::FUNCTION,
        };
        Ok(String::from_static(tag).to_any())
    }
}
