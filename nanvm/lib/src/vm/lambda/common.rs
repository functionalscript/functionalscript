//! The compiler emits the FJS function and its captured dependencies together.
//! VM values are thread-local. Initialize the compiled function once per thread.
use crate::vm::{Any, Array, Function, String, Values};

fn call(body: &Result<Function, Any>, receiver: Any, args: &[Any]) -> Result<Any, Any> {
    body.as_ref()
        .map_err(Clone::clone)?
        .call_args(Values::Receiver(&receiver, args))
}

mod array_concat {
    include!("gen.common/array_concat.rs");
}

pub(super) fn array_concat(receiver: Array, args: &[Any]) -> Result<Any, Any> {
    thread_local! { static BODY: Result<Function, Any> = array_concat::module().and_then(Function::try_from); }
    BODY.with(|body| call(body, receiver.into(), args))
}

mod string_concat {
    include!("gen.common/string_concat.rs");
}

pub(super) fn string_concat(receiver: String, args: &[Any]) -> Result<Any, Any> {
    thread_local! { static BODY: Result<Function, Any> = string_concat::module().and_then(Function::try_from); }
    BODY.with(|body| call(body, receiver.into(), args))
}

mod string_starts_with {
    include!("gen.common/string_starts_with.rs");
}

pub(super) fn string_starts_with(receiver: String, args: &[Any]) -> Result<Any, Any> {
    thread_local! { static BODY: Result<Function, Any> = string_starts_with::module().and_then(Function::try_from); }
    BODY.with(|body| call(body, receiver.into(), args))
}

mod string_code_point_at {
    include!("gen.common/string_code_point_at.rs");
}

pub(super) fn string_code_point_at(receiver: String, args: &[Any]) -> Result<Any, Any> {
    thread_local! { static BODY: Result<Function, Any> = string_code_point_at::module().and_then(Function::try_from); }
    BODY.with(|body| call(body, receiver.into(), args))
}
