use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any, IComplex, IContainer, StaticString,
        any::Typed,
        internal::value::{Internal, Ownership, Type, collect, from_vec},
    },
};
use core::mem::ManuallyDrop;

/// What a string points at, in the value's `index`.
pub(in crate::vm) mod form {
    /// UTF-16 code units: every string built while the program runs, and
    /// a string of one unit, which points into the table of them all.
    pub const UTF16: u16 = 0;
    /// A literal of the program, a [`StaticString`](crate::vm::StaticString):
    /// one byte for each code unit, every byte below `0x80`.
    pub const LITERAL_ASCII: u16 = 1;
    /// A literal of the program, a [`StaticString`](crate::vm::StaticString):
    /// UTF-16 code units.
    pub const LITERAL_UTF16: u16 = 2;
}

/// Every code unit, each at its own index: what a string of one unit points at.
static UNITS: [u16; 0x1_0000] = {
    let mut units = [0; 0x1_0000];
    let mut i = 0;
    while i < units.len() {
        units[i] = i as u16;
        i += 1;
    }
    units
};

/// A string's code units.
#[derive(Clone)]
#[repr(transparent)]
pub struct String(ManuallyDrop<Any>);

/// A value known to be a string is let go of as one, with no type to find.
impl Drop for String {
    #[inline]
    fn drop(&mut self) {
        // SAFETY: the value is a string, holds one reference to what it
        // points at, and gives it up here; the `Any` inside does not drop.
        unsafe { crate::vm::storage::drop_string(self.0.internal()) };
    }
}

impl String {
    const fn of(value: Any) -> Self {
        Self(ManuallyDrop::new(value))
    }
}

// SAFETY: transparent over an `Any`, which every constructor makes a string.
unsafe impl Typed for String {
    const TYPE: Type = Type::String;
}

impl String {
    pub(in crate::vm) fn view(&self) -> crate::vm::ViewAny<'_> {
        self.0.view()
    }

    pub(in crate::vm) fn literal(constant: &'static StaticString) -> Self {
        Self::of(constant.any())
    }

    /// The string of the one code unit `u`, which nothing has to allocate.
    pub(in crate::vm) fn of_unit(u: u16) -> Self {
        let unit: *const u16 = &UNITS[usize::from(u)];
        // SAFETY: one unit that lives as long as the program.
        Self::of(unsafe {
            Any::from_internal(Internal::pointer(
                Ownership::Static,
                Type::String,
                form::UTF16,
                1,
                unit.cast(),
            ))
        })
    }

    fn owned((data, len): (*const u8, u32)) -> Self {
        // SAFETY: a new block of `len` units, kept once.
        Self::of(unsafe {
            Any::from_internal(Internal::pointer(
                Ownership::Dyn,
                Type::String,
                form::UTF16,
                len,
                data,
            ))
        })
    }
}

/// Code unit `i` of the string `v`. Panics if it is out of bounds.
///
/// # Safety
///
/// `v` is a string whose units are alive.
pub(in crate::vm) unsafe fn unit(v: Internal, i: usize) -> u16 {
    let len = v.len() as usize;
    if v.index() == form::LITERAL_ASCII {
        // SAFETY: an ASCII literal points at `len` bytes.
        unsafe { v.items::<u8>(len)[i] }.into()
    } else {
        // SAFETY: any other string points at `len` units.
        unsafe { v.items::<u16>(len)[i] }
    }
}

impl SizedIndex<usize> for String {
    type Output = u16;
    fn length(&self) -> usize {
        self.0.internal().len() as usize
    }
    fn item(&self, i: usize) -> u16 {
        // SAFETY: the string keeps its units while it is borrowed.
        unsafe { unit(self.0.internal(), i) }
    }
}

impl IComplex for String {
    fn ptr_eq(&self, other: &Self) -> bool {
        self.0.internal().same(other.0.internal())
    }
    fn address(&self) -> usize {
        self.0.internal().ptr().addr()
    }
}

impl IContainer for String {
    type Header = ();
    type Item = u16;
    type Items = Self;

    fn new<E>((): (), items: impl IntoIterator<Item = Result<u16, E>>) -> Result<Self, E> {
        Ok(Self::owned(collect(items)?))
    }

    fn from_vec((): (), units: Vec<u16>) -> Self {
        Self::owned(from_vec(units))
    }

    fn header(&self) -> &() {
        &()
    }

    fn items(&self) -> &Self {
        self
    }

    fn is_literal(&self) -> bool {
        self.0.internal().index() != form::UTF16
    }
}
