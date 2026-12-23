use crate::{
    sign::Sign,
    vm::{
        Any, IComplex, IContainer, StaticBigInt,
        any::Typed,
        internal::value::{Internal, Ownership, Type, collect, from_vec},
    },
};
use core::mem::ManuallyDrop;

/// The `index` of a negative bigint. A positive one has zero.
pub(in crate::vm) const NEGATIVE: u16 = 1;

pub(in crate::vm) const fn sign_index(sign: Sign) -> u16 {
    match sign {
        Sign::Positive => 0,
        Sign::Negative => NEGATIVE,
    }
}

/// A bigint's magnitude words, least significant first; its sign is in the value.
#[derive(Clone)]
#[repr(transparent)]
pub struct BigInt(ManuallyDrop<Any>);

/// A value known to be a bigint is let go of as one, with no type to find.
impl Drop for BigInt {
    #[inline]
    fn drop(&mut self) {
        // SAFETY: the value is a bigint, holds one reference to what it
        // points at, and gives it up here; the `Any` inside does not drop.
        unsafe { crate::vm::storage::drop_bigint(self.0.internal()) };
    }
}

impl BigInt {
    const fn of(value: Any) -> Self {
        Self(ManuallyDrop::new(value))
    }
}

// SAFETY: transparent over an `Any`, which every constructor makes a bigint.
unsafe impl Typed for BigInt {
    const TYPE: Type = Type::BigInt;
}

impl BigInt {
    pub(in crate::vm) fn literal(descriptor: &'static StaticBigInt) -> Self {
        Self::of(descriptor.any())
    }

    fn owned(sign: Sign, (data, len): (*const u8, u32)) -> Self {
        // SAFETY: a new block of `len` words, kept once.
        Self::of(unsafe {
            Any::from_internal(Internal::pointer(
                Ownership::Dyn,
                Type::BigInt,
                sign_index(sign),
                len,
                data,
            ))
        })
    }
}

impl IComplex for BigInt {
    fn ptr_eq(&self, other: &Self) -> bool {
        self.0.internal().same(other.0.internal())
    }

    fn address(&self) -> usize {
        self.0.internal().ptr().addr()
    }
}

impl IContainer for BigInt {
    type Header = Sign;
    type Item = u64;
    type Items = [u64];

    fn new<E>(sign: Sign, items: impl IntoIterator<Item = Result<u64, E>>) -> Result<Self, E> {
        Ok(Self::owned(sign, collect(items)?))
    }

    fn from_vec(sign: Sign, words: Vec<u64>) -> Self {
        Self::owned(sign, from_vec(words))
    }

    fn header(&self) -> &Sign {
        if self.0.internal().index() == NEGATIVE {
            &Sign::Negative
        } else {
            &Sign::Positive
        }
    }

    fn items(&self) -> &[u64] {
        let v = self.0.internal();
        // SAFETY: a bigint points at `len` words, which live while it does.
        unsafe { v.items(v.len() as usize) }
    }

    fn is_literal(&self) -> bool {
        !self.0.internal().is_dyn()
    }
}
