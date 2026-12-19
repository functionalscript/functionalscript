//! The compiler emits the FJS function and its captured dependencies together.
//! VM values are thread-local. Initialize the compiled function once per thread.
use crate::vm::{Any, Function, Values, throw};

fn function(module: Any) -> Function {
    Function::try_from(module).unwrap_or_else(|e| throw(e))
}

/// Calls `body` with the receiver before the arguments, each seen where
/// the caller holds it. The slots of a short call are on the stack.
fn call(body: &Function, receiver: crate::vm::ViewAny<'_>, args: &[Any]) -> Any {
    const SHORT: usize = 8;
    if args.len() < SHORT {
        let mut slots = [receiver; SHORT];
        for (slot, arg) in slots[1..].iter_mut().zip(args) {
            *slot = arg.view();
        }
        body.call_args(Values::new(&slots[..=args.len()]))
    } else {
        let slots: Vec<_> = core::iter::once(receiver)
            .chain(args.iter().map(Any::view))
            .collect();
        body.call_args(Values::new(&slots))
    }
}

mod array_concat {
    include!("gen.common/array_concat.rs");
}

pub(super) fn array_concat(receiver: crate::vm::ViewArray<'_>, args: &[Any]) -> Any {
    thread_local! { static BODY: Function = function(array_concat::module()); }
    BODY.with(|body| call(body, receiver.any(), args))
}

mod string_concat {
    include!("gen.common/string_concat.rs");
}

pub(super) fn string_concat(receiver: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    thread_local! { static BODY: Function = function(string_concat::module()); }
    BODY.with(|body| call(body, receiver.any(), args))
}

mod string_starts_with {
    include!("gen.common/string_starts_with.rs");
}

pub(super) fn string_starts_with(receiver: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    thread_local! { static BODY: Function = function(string_starts_with::module()); }
    BODY.with(|body| call(body, receiver.any(), args))
}

mod string_code_point_at {
    include!("gen.common/string_code_point_at.rs");
}

pub(super) fn string_code_point_at(receiver: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    thread_local! { static BODY: Function = function(string_code_point_at::module()); }
    BODY.with(|body| call(body, receiver.any(), args))
}
