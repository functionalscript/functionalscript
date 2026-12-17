use crate::vm::{Any, Nullish, Ref, String, ToAny, ViewAny, known_strings};

impl ViewAny<'_> {
    /// `typeof`. Not a `core::ops` trait — Rust has no unary operator to
    /// spell it with — so this is a plain method, the same as `unary_plus`.
    /// Named `typeof_`, not `type_of`: `typeof` is itself a reserved word, and
    /// a trailing underscore — the convention FJS and JS both use for this —
    /// resolves the collision while keeping the name recognizable. Never
    /// throws.
    /// <https://tc39.es/ecma262/#sec-typeof-operator>
    #[inline]
    pub fn typeof_(self) -> Any {
        let tag = match self.unpack_ref() {
            Ref::Nullish(Nullish::Undefined) => &known_strings::UNDEFINED,
            Ref::Boolean(_) => &known_strings::BOOLEAN,
            Ref::Number(_) => &known_strings::NUMBER,
            Ref::String(_) => &known_strings::STRING,
            Ref::BigInt(_) => &known_strings::BIGINT,
            // `null` is famously an object in JavaScript's `typeof`.
            Ref::Nullish(Nullish::Null) | Ref::Object(_) | Ref::Array(_) => &known_strings::OBJECT,
            Ref::Function(_) => &known_strings::FUNCTION,
        };
        String::from_static(tag).to_any()
    }
}
