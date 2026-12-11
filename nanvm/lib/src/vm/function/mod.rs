mod debug;
mod member_access;
mod partial_eq;
mod values;

pub use values::Values;

use std::rc::Rc;

use crate::vm::{Any, Array, StaticFunction, String, error};

enum Text {
    Utf8(&'static str),
    Vm(String),
}

#[derive(Clone, Copy)]
enum Code {
    Compiled(StaticCode),
    Host(HostCode),
}

struct Entry {
    code: Code,
    length: u32,
    text: Option<Text>,
}

/// Rust code for a compiler-generated function or a runtime closure.
/// The arguments and the function's captured frame are borrowed for the call.
pub type StaticCode = fn(&Function, Values<'_>) -> Result<Any, Any>;

/// Host code receives the caller's arguments array by value.
pub type HostCode = fn(&Function, Array) -> Result<Any, Any>;

/// One member of a function group sharing a captured frame.
pub struct GroupEntry {
    pub code: StaticCode,
    pub length: u32,
    pub text: Option<&'static str>,
}

/// Owned capture storage borrowed by calls. Generated closures store fixed-size
/// slots alongside the function metadata in the same allocation.
pub trait CaptureFrame {
    fn slots(&self) -> Values<'_>;
}

impl CaptureFrame for Array {
    fn slots(&self) -> Values<'_> {
        Values::Array(self)
    }
}

impl<const N: usize> CaptureFrame for [Any; N] {
    fn slots(&self) -> Values<'_> {
        Values::Slice(self)
    }
}

struct Group<Frame, const N: usize> {
    frame: Frame,
    entries: [Entry; N],
}

/// Erase the two array lengths from a function value. The group holds code
/// and captured values, so returning a sibling adds no back edge.
trait Members {
    fn frame(&self) -> Values<'_>;
    fn entries(&self) -> &[Entry];
}

impl<Frame: CaptureFrame, const N: usize> Members for Group<Frame, N> {
    fn frame(&self) -> Values<'_> {
        self.frame.slots()
    }
    fn entries(&self) -> &[Entry] {
        &self.entries
    }
}

#[derive(Clone)]
enum Value {
    Dynamic {
        group: Rc<dyn Members>,
        index: usize,
    },
    Static(&'static StaticFunction),
}

/// A callable value identified by its static descriptor or its closure group and index.
pub struct Function(Value);

impl Clone for Function {
    fn clone(&self) -> Self {
        #[cfg(test)]
        crate::vm::any::inspection_test::record_clone();
        Self(self.0.clone())
    }
}

impl Function {
    /// Construct a runtime closure over its capture frame.
    pub fn static_function(
        code: StaticCode,
        length: u32,
        frame: impl CaptureFrame + 'static,
        text: Option<&'static str>,
    ) -> Self {
        Self::new(Code::Compiled(code), length, frame, text.map(Text::Utf8))
    }

    /// Construct a host function that receives the caller's arguments array.
    pub fn host_function(
        code: HostCode,
        length: u32,
        frame: Array,
        text: Option<&'static str>,
    ) -> Self {
        Self::new(Code::Host(code), length, frame, text.map(Text::Utf8))
    }

    /// Construct a closure whose source text is a VM string.
    pub fn function_with_text(
        code: StaticCode,
        length: u32,
        frame: impl CaptureFrame + 'static,
        text: Option<String>,
    ) -> Self {
        Self::new(Code::Compiled(code), length, frame, text.map(Text::Vm))
    }

    fn code(&self) -> Code {
        match &self.0 {
            Value::Dynamic { group, index } => group.entries()[*index].code,
            Value::Static(descriptor) => Code::Compiled(descriptor.code),
        }
    }

    fn dynamic<const N: usize>(frame: impl CaptureFrame + 'static, entries: [Entry; N]) -> Self {
        assert!(N > 0);
        Self(Value::Dynamic {
            group: Rc::new(Group { frame, entries }),
            index: 0,
        })
    }

    fn new(
        code: Code,
        length: u32,
        frame: impl CaptureFrame + 'static,
        text: Option<Text>,
    ) -> Self {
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
                code: Code::Compiled(entry.code),
                length: entry.length,
                text: entry.text.map(Text::Utf8),
            }),
        )
    }

    /// Select a sibling from this compiler-created function group.
    pub fn group_member(&self, index: usize) -> Self {
        let Value::Dynamic { group, .. } = &self.0 else {
            unreachable!("constant members name one another by descriptor")
        };
        assert!(index < group.entries().len());
        Self(Value::Dynamic {
            group: Rc::clone(group),
            index,
        })
    }

    pub fn from_static(descriptor: &'static StaticFunction) -> Self {
        Self(Value::Static(descriptor))
    }

    pub fn frame(&self) -> Values<'_> {
        match &self.0 {
            Value::Dynamic { group, .. } => group.frame(),
            Value::Static(_) => Values::Slice(&[]),
        }
    }

    pub(crate) fn address(&self) -> usize {
        match &self.0 {
            Value::Dynamic { group, index } => {
                core::ptr::from_ref(&group.entries()[*index]) as usize
            }
            Value::Static(descriptor) => core::ptr::from_ref(*descriptor) as usize,
        }
    }

    pub fn call_slice(&self, args: &[Any]) -> Result<Any, Any> {
        self.call_args(Values::Slice(args))
    }

    /// Forward borrowed slots, retaining an existing arguments array for host code.
    pub fn call_args(&self, args: Values<'_>) -> Result<Any, Any> {
        match self.code() {
            Code::Compiled(code) => code(self, args),
            Code::Host(code) => {
                let array = match args {
                    Values::Slice(items) => Array::from_slice(items),
                    Values::Array(array) => array.clone(),
                    Values::Refs(_) | Values::Receiver(..) => {
                        crate::vm::ToArray::to_array(args.iter())
                    }
                };
                code(self, array)
            }
        }
    }

    pub fn call(&self, args: Array) -> Result<Any, Any> {
        match self.code() {
            Code::Compiled(code) => code(self, Values::Array(&args)),
            Code::Host(code) => code(self, args),
        }
    }

    pub fn length(&self) -> u32 {
        match &self.0 {
            Value::Dynamic { group, index } => group.entries()[*index].length,
            Value::Static(descriptor) => descriptor.length,
        }
    }

    /// Source text when the function has a printable body.
    pub fn source_text(&self) -> Option<String> {
        match &self.0 {
            Value::Dynamic { group, index } => {
                group.entries()[*index]
                    .text
                    .as_ref()
                    .map(|text| match text {
                        Text::Utf8(s) => String::from_utf8(s),
                        Text::Vm(s) => s.clone(),
                    })
            }
            Value::Static(descriptor) => descriptor.text.map(String::from_static),
        }
    }

    /// The result of `String(f)` for a function value.
    pub fn text(&self) -> Result<String, Any> {
        self.source_text().ok_or_else(error::function_text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vm::{ToAny, ToArray};

    #[test]
    fn ordinary_closure_owns_slice_backed_captures() {
        let f = Function::function_with_text(
            |this, _| {
                let Values::Slice(slots) = this.frame() else {
                    panic!("expected inline capture slots")
                };
                Ok(slots[0].clone())
            },
            0,
            [42.0.to_any()],
            None,
        );
        assert_eq!(f.call_slice(&[]).unwrap(), 42.0.to_any());
    }

    fn pair(value: Any) -> Function {
        Function::function_group(
            [value],
            [
                GroupEntry {
                    code: |self_, _| Ok(Function::group_member(self_, 1).to_any()),
                    length: 0,
                    text: None,
                },
                GroupEntry {
                    code: |self_, args| {
                        if Any::argument(args, 0) == Any::undefined() {
                            Ok(Function::group_member(self_, 0).to_any())
                        } else {
                            Ok(Function::frame(self_).item(0))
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
        let first = pair(42.0.to_any());
        let Value::Dynamic { group, .. } = &first.0 else {
            unreachable!()
        };
        let weak = Rc::downgrade(group);
        let second = first.group_member(1);
        assert_eq!(first, second.group_member(0));
        assert_ne!(first, second);
        assert_ne!(first, pair(99.0.to_any()));
        assert_eq!(second.length(), 1);
        assert_eq!(
            second.text(),
            Ok(String::from_utf8("x => x ? captured : first"))
        );
        assert_eq!(first.call([].to_array()), Ok(second.clone().to_any()));
        assert_eq!(second.call([].to_array()), Ok(first.clone().to_any()));
        drop(first);
        assert_eq!(second.call([true.to_any()].to_array()), Ok(42.0.to_any()));
        drop(second);
        assert!(weak.upgrade().is_none());
    }

    #[test]
    fn member_index_can_exceed_one_byte() {
        let entries: [_; 257] = core::array::from_fn(|_| GroupEntry {
            code: |self_, _| Ok(Function::group_member(self_, 256).to_any()),
            length: 0,
            text: None,
        });
        let first = Function::function_group([], entries);
        let last = first.group_member(256);
        assert_ne!(first, last);
        assert_eq!(first.call([].to_array()), Ok(last.clone().to_any()));
        assert_eq!(last.call([].to_array()), Ok(last.clone().to_any()));
    }
}
