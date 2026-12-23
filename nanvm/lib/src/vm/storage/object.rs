use crate::vm::{
    Any, IComplex, Property, StaticAny, String, ViewAny, ViewString,
    any::Typed,
    internal::value::{Internal, Ownership, Type, collect},
};
use core::mem::ManuallyDrop;

/// One own property where an object holds it: its key and then its value,
/// seen. A constant's slot and a counted object's are this one type.
#[derive(Clone, Copy)]
#[repr(C)]
pub struct Slot<'a> {
    pub key: ViewString<'a>,
    pub value: ViewAny<'a>,
}

/// A slot as a counted object is built: the same bytes as owners, so that
/// a source that fails part way drops what it wrote.
#[repr(C)]
struct Owned {
    key: String,
    value: Any,
}

const _: () = assert!(size_of::<Owned>() == size_of::<Slot<'_>>());

/// An object's own properties in VM enumeration order, one [`Slot`] after another.
#[derive(Clone)]
#[repr(transparent)]
pub struct Object(ManuallyDrop<Any>);

/// A value known to be an object is let go of as one, with no type to find.
impl Drop for Object {
    #[inline]
    fn drop(&mut self) {
        // SAFETY: the value is an object, holds one reference to what it
        // points at, and gives it up here; the `Any` inside does not drop.
        unsafe { crate::vm::storage::drop_object(self.0.internal()) };
    }
}

impl Object {
    const fn of(value: Any) -> Self {
        Self(ManuallyDrop::new(value))
    }
}

// SAFETY: transparent over an `Any`, which every constructor makes an object.
unsafe impl Typed for Object {
    const TYPE: Type = Type::Object;
}

impl core::fmt::Debug for Object {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        use crate::vm::container_fmt::container_fmt;
        container_fmt(
            self.slots().iter().map(|s| (&*s.key, &*s.value)),
            '{',
            '}',
            f,
        )
    }
}

impl IComplex for Object {
    fn ptr_eq(&self, other: &Self) -> bool {
        self.0.internal().same(other.0.internal())
    }
    fn address(&self) -> usize {
        self.0.internal().ptr().addr()
    }
}

impl Object {
    /// An object constant as a value. `v` is an object.
    pub(in crate::vm) const fn constant(v: StaticAny) -> Self {
        Self::of(v.load())
    }

    pub(in crate::vm) fn from_properties(properties: impl IntoIterator<Item = Property>) -> Self {
        let slots = properties
            .into_iter()
            .map(|(key, value)| Ok::<_, core::convert::Infallible>(Owned { key, value }));
        let Ok((data, len)) = collect(slots);
        // SAFETY: a new block of `len` slots, kept once.
        Self::of(unsafe {
            Any::from_internal(Internal::pointer(
                Ownership::Dyn,
                Type::Object,
                0,
                len,
                data,
            ))
        })
    }
    /// Whether the object is a constant of the program.
    pub(in crate::vm) fn is_constant(&self) -> bool {
        !self.0.internal().is_dyn()
    }
    pub(in crate::vm) fn slots(&self) -> &[Slot<'_>] {
        let v = self.0.internal();
        // SAFETY: an object points at `len` slots, which live while it does.
        unsafe { v.items(v.len() as usize) }
    }
    pub(in crate::vm) fn length(&self) -> u32 {
        self.0.internal().len()
    }
    pub(in crate::vm) fn property_at(&self, index: u32) -> Property {
        let slot = self.slots()[index as usize];
        (slot.key.keep(), slot.value.keep())
    }
    pub(in crate::vm) fn value_at(&self, index: u32) -> ViewAny<'_> {
        self.slots()[index as usize].value
    }
    pub(in crate::vm) fn key_at(&self, index: u32) -> String {
        self.slots()[index as usize].key.keep()
    }
    /// The own property `key`, where the object holds it. An object built
    /// while the program runs may name a key twice, and the last one is the
    /// property; a constant names a key once.
    pub(in crate::vm) fn find<'a>(slots: &[Slot<'a>], key: &String) -> Option<ViewAny<'a>> {
        slots
            .iter()
            .rev()
            .find(|slot| *slot.key == *key)
            .map(|slot| slot.value)
    }
    pub(in crate::vm) fn has_own_property(&self, key: &String) -> bool {
        Self::find(self.slots(), key).is_some()
    }
    pub(in crate::vm) fn own_property(&self, key: &String) -> Option<ViewAny<'_>> {
        Self::find(self.slots(), key)
    }
}
