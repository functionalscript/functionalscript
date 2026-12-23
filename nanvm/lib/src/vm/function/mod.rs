mod debug;
mod member_access;
mod partial_eq;
mod values;

pub use values::Values;

use core::mem::ManuallyDrop;

use crate::vm::{
    Any, Array, StaticFunction, String, ViewFunction,
    any::Typed,
    error,
    internal::value::{Internal, Ownership, Type, allocate, retain},
    storage::values,
    throw,
};

enum Text {
    Utf8(&'static str),
    Vm(String),
}

struct Entry {
    code: StaticCode,
    length: u32,
    text: Option<Text>,
}

/// Rust code for a compiler-generated function, a runtime closure or a host
/// function. The function called and its arguments are seen for the call.
pub type StaticCode = fn(ViewFunction<'_>, Values<'_>) -> Any;

/// One member of a function group sharing a captured frame.
pub struct GroupEntry {
    pub code: StaticCode,
    pub length: u32,
    pub text: Option<&'static str>,
}

/// The values a closure captures, moved into the block its function group
/// keeps them in.
pub trait CaptureFrame {
    /// How many values the frame holds.
    fn count(&self) -> usize;

    /// Moves the values to `slots`.
    ///
    /// # Safety
    ///
    /// `slots` is room for [`count`](Self::count) values.
    unsafe fn move_to(self, slots: *mut Any);
}

impl CaptureFrame for Array {
    fn count(&self) -> usize {
        self.as_slice().len()
    }
    unsafe fn move_to(self, slots: *mut Any) {
        for (i, item) in self.as_slice().iter().enumerate() {
            // SAFETY: `i` is below the count the caller made room for.
            unsafe { slots.add(i).write(item.keep()) };
        }
    }
}

impl<const N: usize> CaptureFrame for [Any; N] {
    fn count(&self) -> usize {
        N
    }
    unsafe fn move_to(self, slots: *mut Any) {
        // SAFETY: the caller made room for `N` values.
        unsafe { slots.cast::<[Any; N]>().write(self) };
    }
}

/// What follows the captured values in the block of a function group: how
/// many members it has, and then the members. A function value points at
/// the captured values, holds their number as its length and the member it
/// is as its index, so a call finds its frame without reading the block.
#[repr(C)]
struct Members {
    count: usize,
    entries: [Entry; 0],
}

/// Where the members of a group that captures `frame` values start in its block.
const fn members_offset(frame: usize) -> usize {
    frame * size_of::<Any>()
}

const fn block_bytes(frame: usize, members: usize) -> usize {
    members_offset(frame) + core::mem::offset_of!(Members, entries) + members * size_of::<Entry>()
}

/// # Safety
///
/// `v` is a function built while the program runs.
unsafe fn members(v: Internal) -> *mut Members {
    // SAFETY: the members follow the `len` captured values the value points at.
    unsafe {
        v.ptr()
            .cast_mut()
            .add(members_offset(v.len() as usize))
            .cast()
    }
}

/// # Safety
///
/// `v` is a function built while the program runs.
unsafe fn entries<'a>(v: Internal) -> &'a [Entry] {
    // SAFETY: the block holds `count` entries after its count.
    unsafe {
        let members = members(v);
        core::slice::from_raw_parts((&raw const (*members).entries).cast(), (*members).count)
    }
}

/// Drops the members of a function group and answers the size of its
/// block. The captured values are left to the caller, which lets go of them
/// as it does of an array's items. Out of line: a member holds no value but
/// the string of its text, so this never nests.
///
/// # Safety
///
/// `v` is a function built while the program runs, whose block nothing keeps.
#[inline(never)]
pub(in crate::vm) unsafe fn drop_members(v: Internal) -> usize {
    // SAFETY: by the caller's contract.
    unsafe {
        let members = members(v);
        let count = (*members).count;
        core::ptr::drop_in_place(core::ptr::slice_from_raw_parts_mut(
            (&raw mut (*members).entries).cast::<Entry>(),
            count,
        ));
        block_bytes(v.len() as usize, count)
    }
}

/// A callable value identified by its static descriptor or its closure group and index.
#[derive(Clone)]
#[repr(transparent)]
pub struct Function(ManuallyDrop<Any>);

/// A value known to be a function is let go of as one, with no type to find.
impl Drop for Function {
    #[inline]
    fn drop(&mut self) {
        // SAFETY: the value is a function, holds one reference to what it
        // points at, and gives it up here; the `Any` inside does not drop.
        unsafe { crate::vm::storage::drop_function(self.0.internal()) };
    }
}

impl Function {
    const fn of(value: Any) -> Self {
        Self(ManuallyDrop::new(value))
    }
}

// SAFETY: transparent over an `Any`, which every constructor makes a function.
unsafe impl Typed for Function {
    const TYPE: Type = Type::Function;
}

/// What a function is made of: a constant's descriptor, or its member of a group.
enum Kind<'a> {
    Static(&'static StaticFunction),
    Dynamic(&'a Entry),
}

impl Function {
    /// Construct a runtime closure over its capture frame.
    pub fn static_function(
        code: StaticCode,
        length: u32,
        frame: impl CaptureFrame,
        text: Option<&'static str>,
    ) -> Self {
        Self::new(code, length, frame, text.map(Text::Utf8))
    }

    /// Construct a closure whose source text is a VM string.
    pub fn function_with_text(
        code: StaticCode,
        length: u32,
        frame: impl CaptureFrame,
        text: Option<String>,
    ) -> Self {
        Self::new(code, length, frame, text.map(Text::Vm))
    }

    fn kind(&self) -> Kind<'_> {
        let v = self.0.internal();
        // SAFETY: a counted function points at a group and names one of its
        // members; any other points at a descriptor of the program.
        unsafe {
            if v.is_dyn() {
                Kind::Dynamic(&entries(v)[usize::from(v.index())])
            } else {
                Kind::Static(&*v.ptr().cast::<StaticFunction>())
            }
        }
    }

    fn code(&self) -> StaticCode {
        match self.kind() {
            Kind::Dynamic(entry) => entry.code,
            Kind::Static(descriptor) => descriptor.code,
        }
    }

    fn dynamic<const N: usize>(frame: impl CaptureFrame, entries: [Entry; N]) -> Self {
        assert!(N > 0 && N <= 0x1_0000);
        let count = frame.count();
        let len = u32::try_from(count).expect("no more than `u32::MAX` captured values");
        let data = allocate(block_bytes(count, N));
        // SAFETY: the block has room for the captured values, the member
        // count and the members, in that order, and is kept once.
        unsafe {
            let v = Internal::pointer(Ownership::Dyn, Type::Function, 0, len, data);
            let members = members(v);
            (&raw mut (*members).count).write(N);
            (&raw mut (*members).entries)
                .cast::<[Entry; N]>()
                .write(entries);
            frame.move_to(data.cast());
            Self::of(Any::from_internal(v))
        }
    }

    fn new(code: StaticCode, length: u32, frame: impl CaptureFrame, text: Option<Text>) -> Self {
        Self::dynamic(frame, [Entry { code, length, text }])
    }

    /// Construct sibling closures over a shared frame and return the first member.
    pub fn function_group<const S: usize, const N: usize>(
        frame: [Any; S],
        entries: [GroupEntry; N],
    ) -> Self {
        Self::dynamic(
            frame,
            entries.map(|entry| Entry {
                code: entry.code,
                length: entry.length,
                text: entry.text.map(Text::Utf8),
            }),
        )
    }

    /// Select a sibling from this compiler-created function group.
    pub fn group_member(&self, index: usize) -> Self {
        let v = self.0.internal();
        assert!(
            v.is_dyn(),
            "constant members name one another by descriptor"
        );
        // SAFETY: a counted function points at a live group, which the new
        // value keeps once more.
        unsafe {
            assert!(index < entries(v).len());
            retain(v.ptr());
            Self::of(Any::from_internal(v.with_index(index as u16)))
        }
    }

    pub const fn from_static(descriptor: &'static StaticFunction) -> Self {
        Self::of(crate::vm::StaticAny::function(descriptor).load())
    }

    pub fn frame(&self) -> Values<'_> {
        let v = self.0.internal();
        // SAFETY: a function points at `len` captured values, none for a
        // constant, which live while it does.
        Values::new(unsafe { values(v, v.len() as usize) })
    }

    pub(crate) fn address(&self) -> usize {
        match self.kind() {
            Kind::Dynamic(entry) => core::ptr::from_ref(entry) as usize,
            Kind::Static(descriptor) => core::ptr::from_ref(descriptor) as usize,
        }
    }

    pub fn call_slice(&self, args: &[Any]) -> Any {
        self.call_args(args.into())
    }

    /// Call the function with the slots its caller holds.
    pub fn call_args(&self, args: Values<'_>) -> Any {
        (self.code())(self.view(), args)
    }

    pub fn call(&self, args: Array) -> Any {
        self.call_args((&args).into())
    }

    pub fn length(&self) -> u32 {
        match self.kind() {
            Kind::Dynamic(entry) => entry.length,
            Kind::Static(descriptor) => descriptor.length,
        }
    }

    /// Source text when the function has a printable body.
    pub fn source_text(&self) -> Option<String> {
        match self.kind() {
            Kind::Dynamic(entry) => entry.text.as_ref().map(|text| match text {
                Text::Utf8(s) => String::from_utf8(s),
                Text::Vm(s) => s.clone(),
            }),
            Kind::Static(descriptor) => descriptor.text.map(String::from_static),
        }
    }

    /// The result of `String(f)` for a function value.
    pub fn text(&self) -> String {
        self.source_text()
            .unwrap_or_else(|| throw(error::function_text()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vm::{ToAny, ToArray, internal::value::references};

    #[test]
    fn ordinary_closure_owns_slice_backed_captures() {
        let f = Function::function_with_text(
            |this, _| {
                let slots = this.frame();
                assert_eq!(slots.len(), 1);
                slots.item(0).to_any()
            },
            0,
            [42.0.to_any()],
            None,
        );
        assert_eq!(f.call_slice(&[]), 42.0.to_any());
    }

    fn pair(value: Any) -> Function {
        Function::function_group(
            [value],
            [
                GroupEntry {
                    code: |self_, _| self_.group_member(1).to_any(),
                    length: 0,
                    text: None,
                },
                GroupEntry {
                    code: |self_, args| {
                        if Any::argument(args, 0) == Any::undefined() {
                            self_.group_member(0).to_any()
                        } else {
                            self_.frame().item(0).to_any()
                        }
                    },
                    length: 1,
                    text: Some("x => x ? captured : first"),
                },
            ],
        )
    }

    #[test]
    fn members_return_one_another_and_share_their_frame() {
        let captured = [42.0.to_any()].to_array().to_any();
        // SAFETY: the test keeps the captured array.
        let references = || unsafe { references(captured.internal().ptr()) };
        let first = pair(captured.clone());
        assert_eq!(references(), 2);
        let second = first.group_member(1);
        assert_eq!(references(), 2);
        assert_eq!(first, second.group_member(0));
        assert_ne!(first, second);
        assert_ne!(first, pair(99.0.to_any()));
        assert_eq!(second.length(), 1);
        assert_eq!(
            second.text(),
            String::from_utf8("x => x ? captured : first")
        );
        assert_eq!(first.call([].to_array()), second.clone().to_any());
        assert_eq!(second.call([].to_array()), first.clone().to_any());
        drop(first);
        assert_eq!(second.call([true.to_any()].to_array()), captured);
        assert_eq!(references(), 2);
        drop(second);
        assert_eq!(references(), 1);
    }

    #[test]
    fn member_index_can_exceed_one_byte() {
        let entries: [_; 257] = core::array::from_fn(|_| GroupEntry {
            code: |self_, _| self_.group_member(256).to_any(),
            length: 0,
            text: None,
        });
        let first = Function::function_group([], entries);
        let last = first.group_member(256);
        assert_ne!(first, last);
        assert_eq!(first.call([].to_array()), last.clone().to_any());
        assert_eq!(last.call([].to_array()), last.clone().to_any());
    }
}
