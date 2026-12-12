use std::{borrow::Cow, rc::Rc};

use crate::vm::{Any, IComplex, StaticArray};

pub enum Array {
    Owned(Rc<[Any]>),
    Static(&'static StaticArray),
}

impl Clone for Array {
    fn clone(&self) -> Self {
        #[cfg(test)]
        crate::vm::any::inspection_test::record_clone();
        match self {
            Self::Owned(items) => Self::Owned(Rc::clone(items)),
            Self::Static(descriptor) => Self::Static(descriptor),
        }
    }
}

impl Array {
    pub(in crate::vm) fn length(&self) -> u32 {
        match self {
            Self::Owned(items) => items.len() as u32,
            Self::Static(descriptor) => descriptor.0.len() as u32,
        }
    }

    pub(in crate::vm) fn item(&self, index: u32) -> Any {
        match self {
            Self::Owned(items) => items[index as usize].clone(),
            Self::Static(descriptor) => descriptor.0[index as usize].load(),
        }
    }

    pub(in crate::vm) fn lend(&self, index: u32) -> Cow<'_, Any> {
        match self {
            Self::Owned(items) => Cow::Borrowed(&items[index as usize]),
            Self::Static(descriptor) => Cow::Owned(descriptor.0[index as usize].load()),
        }
    }
}

impl IComplex for Array {
    fn ptr_eq(&self, other: &Self) -> bool {
        self.address() == other.address()
    }

    fn address(&self) -> usize {
        match self {
            Self::Owned(items) => Rc::as_ptr(items).cast::<()>() as usize,
            Self::Static(descriptor) => core::ptr::from_ref(*descriptor) as usize,
        }
    }
}
