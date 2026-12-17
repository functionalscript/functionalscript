mod add;
mod building;
pub mod casing;
mod cmp;
pub(crate) mod code_unit;
pub(crate) mod create;
mod debug;
mod from;
mod from_char_code;
mod index;
mod member_access;
mod partial_eq;
mod patterns;
mod reads;
mod search;

pub mod to_string;

/// ```
/// use nanvm_lib::{
///     vm::{String, Any, ToString, ToAny},
///     common::sized_index::SizedIndex,
/// };
/// fn string_test() {
///     let a: String = String::from_utf8("Hello, world!");
///     assert_eq!(a.length(), 13);
///     assert_eq!(a.item(12), '!' as u16);
///     let b: String = ['H' as u16, 'i' as u16, '!' as u16].to_string();
///     let c = a.clone() + b;
///     let ac: Any = c.to_any();
///     let d: String = ac.try_into().unwrap();
///     assert_eq!(d.length(), 16);
///     assert_eq!(format!("{d:?}"), r#""Hello, world!Hi!""#);
///     assert_eq!(char::decode_utf16(d.clone()).map(Result::unwrap).collect::<std::string::String>(), "Hello, world!Hi!");
///     let n = String::from_utf8("Hello, world!Hi!");
///     assert_eq!(d, n);
///     assert_eq!(d, d);
///     assert_ne!(d, a);
/// }
///
/// string_test();
/// ```
#[derive(Clone)]
#[repr(transparent)]
pub struct String(crate::vm::storage::String);

// SAFETY: transparent over the storage string, itself transparent over an `Any` that is a string.
unsafe impl crate::vm::any::Typed for String {
    const TYPE: crate::vm::internal::value::Type = crate::vm::internal::value::Type::String;
}

impl String {
    #[inline]
    pub fn from_static(value: &'static crate::vm::StaticString) -> Self {
        Self(crate::vm::storage::String::literal(value))
    }
}
