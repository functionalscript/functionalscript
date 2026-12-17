mod index;
mod member_access;
mod own_entries;
mod own_property;
mod partial_eq;

pub use own_entries::OwnEntries;

pub mod property;
pub mod to_object;

/// ```
/// use nanvm_lib::vm::{Any, Array, Object, String, ToAny, ToObject};
/// fn object_test() {
///     let b: Object = [(String::from_utf8("a"), true.to_any())].to_object();
///     let b1: Object = [(String::from_utf8("a"), true.to_any())].to_object();
///     assert_eq!(b, b);
///     assert_ne!(b, b1);
///     let ac: Any = b.clone().to_any();
///     let d: Object = ac.try_into().unwrap();
///     assert_eq!(d, b);
/// }
///
/// object_test();
/// ```
#[derive(Clone)]
#[repr(transparent)]
pub struct Object(crate::vm::storage::Object);

// SAFETY: transparent over the storage object, itself transparent over an `Any` that is an object.
unsafe impl crate::vm::any::Typed for Object {
    const TYPE: crate::vm::internal::value::Type = crate::vm::internal::value::Type::Object;
}

impl Object {
    #[inline]
    pub const fn from_static<const N: usize>(value: &'static crate::vm::StaticObject<N>) -> Self {
        Self(crate::vm::storage::Object::constant(
            crate::vm::StaticAny::object(value),
        ))
    }
}

impl core::fmt::Debug for Object {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        self.0.fmt(f)
    }
}
