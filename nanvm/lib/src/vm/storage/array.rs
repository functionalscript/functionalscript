use crate::vm::{
    Any, IComplex, StaticAny, ViewAny,
    any::Typed,
    internal::value::{Internal, Ownership, Type, collect},
};

/// An array's items, one value after another.
#[derive(Clone)]
#[repr(transparent)]
pub struct Array(Any);

// SAFETY: transparent over an `Any`, which every constructor makes an array.
unsafe impl Typed for Array {
    const TYPE: Type = Type::Array;
}

impl Array {
    /// An array constant as a value. `v` is an array.
    #[inline]
    pub(in crate::vm) const fn constant(v: StaticAny) -> Self {
        Self(v.load())
    }

    pub(in crate::vm) fn from_items(items: impl IntoIterator<Item = Any>) -> Self {
        let Ok((data, len)) = collect(items.into_iter().map(Ok::<_, core::convert::Infallible>));
        // SAFETY: a new block of `len` values, kept once.
        Self(unsafe {
            Any::from_internal(Internal::pointer(Ownership::Dyn, Type::Array, 0, len, data))
        })
    }

    pub(in crate::vm) fn as_slice(&self) -> &[Any] {
        let v = self.0.internal();
        // SAFETY: an array points at `len` values, which live while it does.
        unsafe { v.items(v.len() as usize) }
    }

    pub(in crate::vm) fn length(&self) -> u32 {
        self.0.internal().len()
    }

    /// Panics if the index is out of bounds.
    pub(in crate::vm) fn item(&self, index: u32) -> Any {
        self.as_slice()[index as usize].clone()
    }

    /// Panics if the index is out of bounds.
    pub(in crate::vm) fn lend(&self, index: u32) -> ViewAny<'_> {
        self.as_slice()[index as usize].view()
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
