use std::rc::Rc;

use crate::{
    sign::Sign,
    vm::{IComplex, IContainer, StaticBigInt},
};

pub enum BigInt {
    Owned { sign: Sign, words: Rc<[u64]> },
    Static(&'static StaticBigInt),
}

impl Clone for BigInt {
    fn clone(&self) -> Self {
        #[cfg(test)]
        crate::vm::any::inspection_test::record_clone();
        match self {
            Self::Owned { sign, words } => Self::Owned {
                sign: *sign,
                words: Rc::clone(words),
            },
            Self::Static(descriptor) => Self::Static(descriptor),
        }
    }
}

impl BigInt {
    pub(in crate::vm) fn literal(descriptor: &'static StaticBigInt) -> Self {
        Self::Static(descriptor)
    }
}

impl IComplex for BigInt {
    fn ptr_eq(&self, other: &Self) -> bool {
        self.header() == other.header() && self.address() == other.address()
    }

    fn address(&self) -> usize {
        match self {
            Self::Owned { words, .. } => Rc::as_ptr(words).cast::<()>() as usize,
            Self::Static(descriptor) => core::ptr::from_ref(*descriptor) as usize,
        }
    }
}

impl IContainer for BigInt {
    type Header = Sign;
    type Item = u64;
    type Items = [u64];

    fn new<E>(sign: Sign, items: impl IntoIterator<Item = Result<u64, E>>) -> Result<Self, E> {
        Ok(Self::Owned {
            sign,
            words: items.into_iter().collect::<Result<_, _>>()?,
        })
    }

    fn from_vec(sign: Sign, words: Vec<u64>) -> Self {
        Self::Owned {
            sign,
            words: words.into(),
        }
    }

    fn header(&self) -> &Sign {
        match self {
            Self::Owned { sign, .. } => sign,
            Self::Static(descriptor) => &descriptor.sign,
        }
    }

    fn items(&self) -> &[u64] {
        match self {
            Self::Owned { words, .. } => words,
            Self::Static(descriptor) => descriptor.words(),
        }
    }

    fn is_literal(&self) -> bool {
        matches!(self, Self::Static(_))
    }
}
