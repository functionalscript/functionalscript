//! The compiler emits the FJS function and its captured dependencies together.
//! VM values are thread-local. Initialize the compiled function once per thread.
use crate::vm::{Any, Array, Function, String, Values};

macro_rules! common_member {
    ($name:ident, $receiver:ty) => {
        mod $name {
            include!(concat!("gen.common/", stringify!($name), ".rs"));
        }

        pub(super) fn $name(receiver: $receiver, args: &[Any]) -> Result<Any, Any> {
            thread_local! { static BODY: Result<Function, Any> = $name::module().and_then(Function::try_from); }
            BODY.with(|body| body.as_ref().map_err(Clone::clone)?.call_args(Values::Receiver(&receiver.into(), args)))
        }
    };
}

common_member!(array_map, Array);
common_member!(array_reduce, Array);
common_member!(array_reduce_right, Array);
common_member!(array_concat, Array);
common_member!(string_concat, String);
common_member!(string_starts_with, String);
common_member!(string_code_point_at, String);
