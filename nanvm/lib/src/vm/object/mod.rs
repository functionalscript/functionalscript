mod index;
mod member_access;
mod own_entries;
mod own_property;
mod partial_eq;

pub mod property;
pub mod to_object;

use crate::vm::IVm;

/// ```
/// use nanvm_lib::{vm::{Object, ToObject, IVm, Array, Any, ToAny}, naive::Naive};
/// fn object_test<A: IVm>() {
///     let b: Object<A> = [("a".into(), true.to_any())].to_object();
///     let b1: Object<A> = [("a".into(), true.to_any())].to_object();
///     assert_eq!(b, b);
///     assert_ne!(b, b1);
///     let ac: Any<A> = b.clone().to_any();
///     let d: Object<A> = ac.try_into().unwrap();
///     assert_eq!(d, b);
/// }
///
/// object_test::<Naive>();
/// ```
#[derive(Clone)]
pub struct Object<A: IVm = crate::naive::Naive>(A::InternalObject);

impl<A: crate::vm::IStaticVm> Object<A> {
    pub fn from_static(value: &'static crate::vm::StaticObject<A>) -> Self {
        Self(A::load_object(value))
    }
}

impl<A: IVm> core::fmt::Debug for Object<A> {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        self.0.fmt(f)
    }
}
