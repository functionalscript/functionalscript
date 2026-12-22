use crate::vm::{
    Any, IComplex, StaticAny, ViewAny,
    any::Typed,
    internal::value::{Internal, Ownership, Type, collect},
    storage::values,
};
use core::mem::ManuallyDrop;

/// An array's items, one value after another: a constant's and a counted
/// array's alike are read as views.
#[derive(Clone)]
#[repr(transparent)]
pub struct Array(ManuallyDrop<Any>);

/// A value known to be an array is let go of as one, with no type to find.
impl Drop for Array {
    #[inline]
    fn drop(&mut self) {
        // SAFETY: the value is an array, holds one reference to what it
        // points at, and gives it up here; the `Any` inside does not drop.
        unsafe { crate::vm::storage::drop_array(self.0.internal()) };
    }
}

impl Array {
    const fn of(value: Any) -> Self {
        Self(ManuallyDrop::new(value))
    }
}

// SAFETY: transparent over an `Any`, which every constructor makes an array.
unsafe impl Typed for Array {
    const TYPE: Type = Type::Array;
}

impl Array {
    /// An array constant as a value. `v` is an array.
    pub(in crate::vm) const fn constant(v: StaticAny) -> Self {
        Self::of(v.load())
    }

    pub(in crate::vm) fn from_items(items: impl IntoIterator<Item = Any>) -> Self {
        let Ok((data, len)) = collect(items.into_iter().map(Ok::<_, core::convert::Infallible>));
        // SAFETY: a new block of `len` values, kept once.
        Self::of(unsafe {
            Any::from_internal(Internal::pointer(Ownership::Dyn, Type::Array, 0, len, data))
        })
    }

    pub(in crate::vm) fn view(&self) -> ViewAny<'_> {
        self.0.view()
    }

    pub(in crate::vm) fn as_slice(&self) -> &[ViewAny<'_>] {
        let v = self.0.internal();
        // SAFETY: an array points at `len` values, which live while it does.
        unsafe { values(v, v.len() as usize) }
    }

    pub(in crate::vm) fn length(&self) -> u32 {
        self.0.internal().len()
    }

    /// Panics if the index is out of bounds.
    pub(in crate::vm) fn lend(&self, index: u32) -> ViewAny<'_> {
        self.as_slice()[index as usize]
    }
}

impl IComplex for Array {
    fn ptr_eq(&self, other: &Self) -> bool {
        self.0.internal().same(other.0.internal())
    }
    fn address(&self) -> usize {
        self.0.internal().ptr().addr()
    }
}
