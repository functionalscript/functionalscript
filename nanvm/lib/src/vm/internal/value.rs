//! The sixteen bytes every VM value is made of, and the counted blocks a
//! value built while the program runs points at.
//!
//! A value is two words. The first says what it is: who keeps its data
//! ([`Ownership`]), its [`Type`], a small `index` the type gives a meaning
//! to, and a length. The second is the value itself, a number's bits or a
//! pointer to the data. A constant and a value the program built have one
//! shape and point at data of one layout, so a read does not ask which of
//! the two it has; only keeping a value and letting go of it do, and that is
//! one test of one bit.
//!
//! The first word is never zero, which leaves `Option` of a value at
//! sixteen bytes, and both words are scalars, which lets a value travel in
//! two registers.

use core::{cell::Cell, num::NonZeroU64};
use std::alloc::{Layout, alloc, dealloc, handle_alloc_error};

/// Who keeps the data a value points at.
#[repr(u8)]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Ownership {
    /// The program's own data, or no data at all. Nothing is counted.
    Static = 0,
    /// A counted block: every value kept counts one reference to it.
    Dyn = 1,
}

/// What a value is. Never zero, so that the first word is not.
#[repr(u8)]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Type {
    Undefined = 1,
    Null = 2,
    Boolean = 3,
    Number = 4,
    String = 5,
    BigInt = 6,
    Object = 7,
    Array = 8,
    Function = 9,
}

/// The second word: a number's bits or a pointer. On a 64-bit target it is
/// a pointer either way, so that a value is two scalars and a constant can
/// hold an address; bits are a pointer that points nowhere.
#[cfg(target_pointer_width = "64")]
mod word {
    #[derive(Clone, Copy)]
    #[repr(transparent)]
    pub struct Word(*const u8);

    impl Word {
        pub const fn from_bits(bits: u64) -> Self {
            Self(core::ptr::without_provenance(bits as usize))
        }
        pub const fn from_ptr(ptr: *const u8) -> Self {
            Self(ptr)
        }
        pub fn bits(self) -> u64 {
            self.0.addr() as u64
        }
        pub const fn ptr(self) -> *const u8 {
            self.0
        }
    }
}

/// Where a pointer is narrower than a number, the word is either.
#[cfg(not(target_pointer_width = "64"))]
mod word {
    #[derive(Clone, Copy)]
    #[repr(C)]
    pub union Word {
        bits: u64,
        ptr: *const u8,
    }

    impl Word {
        pub const fn from_bits(bits: u64) -> Self {
            Self { bits }
        }
        pub const fn from_ptr(ptr: *const u8) -> Self {
            let mut word = Self { bits: 0 };
            word.ptr = ptr;
            word
        }
        pub fn bits(self) -> u64 {
            // SAFETY: every bit of the word is initialized by both constructors.
            unsafe { self.bits }
        }
        pub const fn ptr(self) -> *const u8 {
            // SAFETY: as `bits`; a word of bits is never read as a pointer
            // that is then followed.
            unsafe { self.ptr }
        }
    }
}

pub use word::Word;

const TYPE_SHIFT: u32 = 8;
const INDEX_SHIFT: u32 = 16;
const LEN_SHIFT: u32 = 32;
const DYN: u64 = Ownership::Dyn as u64;

/// A value's sixteen bytes. `Copy`: what it costs to keep one is the
/// business of the wrappers around it.
#[derive(Clone, Copy)]
#[repr(C)]
pub struct Internal {
    meta: NonZeroU64,
    word: Word,
}

impl Internal {
    const fn new(own: Ownership, type_: Type, index: u16, len: u32, word: Word) -> Self {
        let meta = own as u64
            | (type_ as u64) << TYPE_SHIFT
            | (index as u64) << INDEX_SHIFT
            | (len as u64) << LEN_SHIFT;
        // A type is never zero.
        Self {
            meta: NonZeroU64::new(meta).unwrap(),
            word,
        }
    }

    /// A value that is its own bits and points at nothing.
    pub const fn scalar(type_: Type, bits: u64) -> Self {
        Self::new(Ownership::Static, type_, 0, 0, Word::from_bits(bits))
    }

    /// A value that points at data.
    ///
    /// # Safety
    ///
    /// `ptr` is the data `type_`, `index` and `len` describe, laid out as
    /// its type lays it out. For [`Ownership::Static`] it lives as long as
    /// the program; for [`Ownership::Dyn`] it is the data of a counted
    /// block, and the caller hands over one reference to it.
    pub const unsafe fn pointer(
        own: Ownership,
        type_: Type,
        index: u16,
        len: u32,
        ptr: *const u8,
    ) -> Self {
        Self::new(own, type_, index, len, Word::from_ptr(ptr))
    }

    pub const fn is_dyn(self) -> bool {
        self.meta.get() & DYN != 0
    }

    pub const fn type_(self) -> Type {
        // SAFETY: the byte was written from a `Type` by `new`.
        unsafe { core::mem::transmute::<u8, Type>((self.meta.get() >> TYPE_SHIFT) as u8) }
    }

    pub const fn index(self) -> u16 {
        (self.meta.get() >> INDEX_SHIFT) as u16
    }

    pub const fn len(self) -> u32 {
        (self.meta.get() >> LEN_SHIFT) as u32
    }

    pub fn bits(self) -> u64 {
        self.word.bits()
    }

    pub const fn ptr(self) -> *const u8 {
        self.word.ptr()
    }

    /// The same data under another `index`.
    pub const fn with_index(self, index: u16) -> Self {
        let cleared = self.meta.get() & !(0xffff << INDEX_SHIFT);
        Self {
            meta: NonZeroU64::new(cleared | (index as u64) << INDEX_SHIFT).unwrap(),
            word: self.word,
        }
    }

    /// Whether the two are one: the same sixteen bytes.
    pub fn same(self, other: Self) -> bool {
        self.meta == other.meta && self.word.ptr().addr() == other.word.ptr().addr()
    }

    /// The `count` items of `T` the value points at.
    ///
    /// # Safety
    ///
    /// The value points at `count` items of `T`, and nothing frees them
    /// during `'a`.
    pub unsafe fn items<'a, T>(self, count: usize) -> &'a [T] {
        // SAFETY: by the caller's contract.
        unsafe { core::slice::from_raw_parts(self.ptr().cast::<T>(), count) }
    }
}

/// What precedes the data of a counted block: the number of values that
/// keep it. A constant's data has nothing before it that is read.
#[repr(C, align(8))]
struct Header(Cell<usize>);

const HEADER: usize = size_of::<Header>();

/// The most a block's data is aligned to: a value's own alignment.
const ALIGN: usize = align_of::<Header>();

fn layout(bytes: usize) -> Layout {
    Layout::from_size_align(HEADER + bytes, ALIGN).expect("a block that fits the address space")
}

/// A new block of `bytes` of data, kept once. Answers the data, which is
/// uninitialized.
pub fn allocate(bytes: usize) -> *mut u8 {
    let layout = layout(bytes);
    // SAFETY: the layout is never of size zero: it holds the header.
    let block = unsafe { alloc(layout) };
    if block.is_null() {
        handle_alloc_error(layout);
    }
    // SAFETY: the block is `layout`'s, aligned for and at least as large as a header.
    unsafe {
        block.cast::<Header>().write(Header(Cell::new(1)));
        block.add(HEADER)
    }
}

/// # Safety
///
/// `data` is the data of a live counted block.
unsafe fn count<'a>(data: *const u8) -> &'a Cell<usize> {
    // SAFETY: a counted block's header precedes its data.
    unsafe { &(*data.sub(HEADER).cast::<Header>()).0 }
}

/// One more value keeps the block.
///
/// # Safety
///
/// `data` is the data of a live counted block.
pub unsafe fn retain(data: *const u8) {
    // SAFETY: by the caller's contract.
    let count = unsafe { count(data) };
    let next = count.get().wrapping_add(1);
    count.set(next);
    if next == 0 {
        // More references than addresses: only leaked ones get here.
        std::process::abort();
    }
}

/// One value fewer keeps the block. Answers whether it was the last one,
/// and the caller then drops what the block holds and frees it.
///
/// # Safety
///
/// `data` is the data of a live counted block, and the caller gives up one
/// reference to it.
pub unsafe fn release(data: *const u8) -> bool {
    // SAFETY: by the caller's contract.
    let count = unsafe { count(data) };
    let next = count.get() - 1;
    count.set(next);
    next == 0
}

/// How many values keep the block.
///
/// # Safety
///
/// `data` is the data of a live counted block.
#[cfg(test)]
pub unsafe fn references(data: *const u8) -> usize {
    // SAFETY: by the caller's contract.
    unsafe { count(data) }.get()
}

/// Notes `position` in the header of a block nothing keeps: its count is
/// over, and the block is being emptied from that position down.
///
/// # Safety
///
/// `data` is the data of a counted block that nothing keeps.
pub unsafe fn set_position(data: *const u8, position: usize) {
    // SAFETY: by the caller's contract.
    unsafe { count(data) }.set(position);
}

/// The position [`set_position`] noted.
///
/// # Safety
///
/// As [`set_position`], which noted a position in this block.
pub unsafe fn position(data: *const u8) -> usize {
    // SAFETY: by the caller's contract.
    unsafe { count(data) }.get()
}

/// # Safety
///
/// `data` is the data of a counted block of `bytes` that nothing keeps.
pub unsafe fn free(data: *const u8, bytes: usize) {
    // SAFETY: the block was allocated with this layout by `allocate`.
    unsafe { dealloc(data.sub(HEADER).cast_mut(), layout(bytes)) }
}

/// A block being filled with items of `T`. Dropped before it is finished,
/// it drops the items written and frees the block, so a source that fails
/// or panics part way leaks nothing.
pub struct Partial<T> {
    data: *mut T,
    capacity: usize,
    len: usize,
}

impl<T> Partial<T> {
    pub fn new(capacity: usize) -> Self {
        debug_assert!(align_of::<T>() <= ALIGN);
        Self {
            data: allocate(Self::bytes(capacity)).cast::<T>(),
            capacity,
            len: 0,
        }
    }

    fn bytes(capacity: usize) -> usize {
        capacity
            .checked_mul(size_of::<T>())
            .expect("a block that fits the address space")
    }

    pub fn is_full(&self) -> bool {
        self.len == self.capacity
    }

    /// Panics if the block is full.
    pub fn push(&mut self, item: T) {
        assert!(!self.is_full());
        // SAFETY: `len < capacity`, so the slot is the block's and unwritten.
        unsafe { self.data.add(self.len).write(item) };
        self.len += 1;
    }

    /// The data of the full block and its length. Panics if it is not full:
    /// a block is freed by its length.
    pub fn finish(self) -> (*const u8, u32) {
        assert!(self.is_full());
        let len = u32::try_from(self.len).expect("no more than `u32::MAX` items");
        let data = self.data.cast::<u8>().cast_const();
        core::mem::forget(self);
        (data, len)
    }

    /// The items written so far, taken back out of the block.
    fn into_vec(mut self) -> Vec<T> {
        let mut items = Vec::with_capacity(self.len);
        // SAFETY: the first `len` slots are written; the vector takes them
        // over, and `len = 0` keeps the drop below from dropping them again.
        unsafe {
            core::ptr::copy_nonoverlapping(self.data, items.as_mut_ptr(), self.len);
            items.set_len(self.len);
        }
        self.len = 0;
        items
    }
}

impl<T> Drop for Partial<T> {
    fn drop(&mut self) {
        // SAFETY: the first `len` slots are written, and the block is this
        // value's alone, allocated for `capacity` items.
        unsafe {
            core::ptr::drop_in_place(core::ptr::slice_from_raw_parts_mut(self.data, self.len));
            free(self.data.cast::<u8>(), Self::bytes(self.capacity));
        }
    }
}

/// The items of a vector, moved into a block of their number.
pub fn from_vec<T>(items: Vec<T>) -> (*const u8, u32) {
    let mut block = Partial::new(items.len());
    for item in items {
        block.push(item);
    }
    block.finish()
}

/// The items of `source`, written into a block of their number as they
/// come, where the source says how many it has and is right. One that is
/// wrong, or does not say, has its items gathered first.
pub fn collect<T, E>(
    source: impl IntoIterator<Item = Result<T, E>>,
) -> Result<(*const u8, u32), E> {
    let mut source = source.into_iter();
    let (lower, upper) = source.size_hint();
    if upper != Some(lower) {
        return Ok(from_vec(source.collect::<Result<Vec<T>, E>>()?));
    }
    let mut block = Partial::new(lower);
    while !block.is_full() {
        match source.next() {
            Some(item) => block.push(item?),
            None => return Ok(from_vec(block.into_vec())),
        }
    }
    match source.next() {
        None => Ok(block.finish()),
        Some(extra) => {
            let mut items = block.into_vec();
            items.push(extra?);
            for item in source {
                items.push(item?);
            }
            Ok(from_vec(items))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_words_of_a_value() {
        assert_eq!(size_of::<Internal>(), 16);
        assert_eq!(size_of::<Option<Internal>>(), 16);
        let n = Internal::scalar(Type::Number, 1.5f64.to_bits());
        assert!(!n.is_dyn());
        assert_eq!(n.type_(), Type::Number);
        assert_eq!(f64::from_bits(n.bits()), 1.5);
        assert_eq!((n.index(), n.len()), (0, 0));
        let all = Internal::scalar(Type::Number, u64::MAX);
        assert_eq!(all.bits(), u64::MAX);
        static UNITS: [u16; 3] = [0x61, 0x62, 0x63];
        // SAFETY: three units that live as long as the program.
        let s = unsafe {
            Internal::pointer(
                Ownership::Static,
                Type::String,
                0xffff,
                3,
                UNITS.as_ptr().cast(),
            )
        };
        assert_eq!((s.type_(), s.index(), s.len()), (Type::String, 0xffff, 3));
        // SAFETY: as above.
        assert_eq!(unsafe { s.items::<u16>(3) }, &UNITS);
        let other = s.with_index(7);
        assert_eq!(
            (other.type_(), other.index(), other.len()),
            (Type::String, 7, 3)
        );
        assert!(s.same(s));
        assert!(!s.same(other));
        assert!(!n.same(all));
    }

    #[test]
    fn a_block_is_counted_and_freed() {
        let data = allocate(16);
        // SAFETY: a live block of this test's own.
        unsafe {
            assert_eq!(references(data), 1);
            retain(data);
            assert_eq!(references(data), 2);
            assert!(!release(data));
            assert!(release(data));
            free(data, 16);
        }
    }

    fn sum(result: Result<(*const u8, u32), ()>) -> Option<u64> {
        let (data, len) = result.ok()?;
        // SAFETY: a block of `len` words that this function alone keeps.
        unsafe {
            let total = core::slice::from_raw_parts(data.cast::<u64>(), len as usize)
                .iter()
                .sum();
            assert!(release(data));
            free(data, len as usize * 8);
            Some(total)
        }
    }

    /// A source whose size hint is wrong by `off` either way.
    struct Liar(core::ops::Range<u64>, isize);

    impl Iterator for Liar {
        type Item = Result<u64, ()>;
        fn next(&mut self) -> Option<Self::Item> {
            self.0.next().map(Ok)
        }
        fn size_hint(&self) -> (usize, Option<usize>) {
            let n = (self.0.end - self.0.start) as isize + self.1;
            (n as usize, Some(n as usize))
        }
    }

    #[test]
    fn collect_trusts_no_size_hint() {
        assert_eq!(sum(collect((1..=4u64).map(Ok))), Some(10));
        assert_eq!(
            sum(collect((1..=4u64).filter(|v| v % 2 == 0).map(Ok))),
            Some(6)
        );
        assert_eq!(sum(collect(Liar(1..5, 0))), Some(10));
        assert_eq!(sum(collect(Liar(1..5, 2))), Some(10));
        assert_eq!(sum(collect(Liar(1..5, -2))), Some(10));
        assert_eq!(
            sum(collect((1..=4u64).map(|v| if v == 3 {
                Err(())
            } else {
                Ok(v)
            }))),
            None
        );
        assert_eq!(
            sum(collect(core::iter::empty::<Result<u64, ()>>())),
            Some(0)
        );
        assert_eq!(sum(Ok(from_vec([5u64, 6].to_vec()))), Some(11));
    }

    #[test]
    fn a_partial_block_drops_what_it_holds() {
        let kept = std::rc::Rc::new(());
        let mut block = Partial::new(3);
        block.push(kept.clone());
        block.push(kept.clone());
        assert_eq!(std::rc::Rc::strong_count(&kept), 3);
        drop(block);
        assert_eq!(std::rc::Rc::strong_count(&kept), 1);
    }
}
