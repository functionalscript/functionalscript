use crate::vm::{Any, IComplex, Property, StaticObject, String};
use std::rc::Rc;

pub enum Object {
    Owned(Rc<[Property]>),
    Static(&'static StaticObject),
}

impl Clone for Object {
    fn clone(&self) -> Self {
        #[cfg(test)]
        crate::vm::any::inspection_test::record_clone();
        match self {
            Self::Owned(items) => Self::Owned(items.clone()),
            Self::Static(object) => Self::Static(object),
        }
    }
}

impl core::fmt::Debug for Object {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        use crate::vm::container_fmt::container_fmt;
        match self {
            Self::Owned(items) => container_fmt(items.iter(), '{', '}', f),
            Self::Static(_) => {
                container_fmt((0..self.length()).map(|i| self.property_at(i)), '{', '}', f)
            }
        }
    }
}

impl IComplex for Object {
    fn ptr_eq(&self, other: &Self) -> bool {
        self.address() == other.address()
    }
    fn address(&self) -> usize {
        match self {
            Self::Owned(items) => Rc::as_ptr(items).cast::<()>() as usize,
            Self::Static(object) => core::ptr::from_ref(*object) as usize,
        }
    }
}

impl Object {
    pub(in crate::vm) fn from_properties(properties: impl IntoIterator<Item = Property>) -> Self {
        Self::Owned(properties.into_iter().collect())
    }
    pub(in crate::vm) fn length(&self) -> u32 {
        match self {
            Self::Owned(items) => items.len() as u32,
            Self::Static(object) => object.0.len() as u32,
        }
    }
    pub(in crate::vm) fn property_at(&self, index: u32) -> Property {
        match self {
            Self::Owned(items) => items[index as usize].clone(),
            Self::Static(object) => {
                let (key, value) = &object.0[index as usize];
                (String::from_static(key), value.load())
            }
        }
    }
    pub(in crate::vm) fn value_at(&self, index: u32) -> Any {
        match self {
            Self::Owned(items) => items[index as usize].1.clone(),
            Self::Static(object) => object.0[index as usize].1.load(),
        }
    }
    pub(in crate::vm) fn key_at(&self, index: u32) -> String {
        match self {
            Self::Owned(items) => items[index as usize].0.clone(),
            Self::Static(object) => String::from_static(object.0[index as usize].0),
        }
    }
    pub(in crate::vm) fn has_own_property(&self, key: &String) -> bool {
        match self {
            Self::Owned(items) => items.iter().rev().any(|(k, _)| k == key),
            Self::Static(object) => object.0.iter().any(|(k, _)| String::from_static(k) == *key),
        }
    }
    pub(in crate::vm) fn own_property(&self, key: &String) -> Option<Any> {
        match self {
            Self::Owned(items) => items
                .iter()
                .rev()
                .find(|(k, _)| k == key)
                .map(|(_, v)| v.clone()),
            Self::Static(object) => object
                .0
                .iter()
                .find(|(k, _)| String::from_static(k) == *key)
                .map(|(_, v)| v.load()),
        }
    }
}
