use crate::vm::{Any, Array, Function, StaticCode, ToAny, array::callback::callback, throw};

/// An implementation captured by the generated runtime's common member
/// wrappers. Each receives the array and callback as its first two arguments.
/// The wrappers own receiver checks, binding and observable function text.
fn body(code: StaticCode) -> Any {
    Function::static_function(code, 2, Array::default(), None).to_any()
}

/// The Rust implementation of the common array map body.
pub fn array_map_body() -> Any {
    body(|_, args| {
        let array = Any::view_argument(args, 0)
            .try_array()
            .unwrap_or_else(|| throw(crate::vm::error::unexpected_type()));
        array.map(Any::view_argument(args, 1)).to_any()
    })
}

/// The Rust implementation of the common left-to-right reduction.
pub fn array_reduce_body() -> Any {
    body(|_, args| {
        let array = Any::view_argument(args, 0)
            .try_array()
            .unwrap_or_else(|| throw(crate::vm::error::unexpected_type()));
        array.reduce(&callback(Any::view_argument(args, 1)), args.present(2))
    })
}

/// The Rust implementation of the common right-to-left reduction.
pub fn array_reduce_right_body() -> Any {
    body(|_, args| {
        let array = Any::view_argument(args, 0)
            .try_array()
            .unwrap_or_else(|| throw(crate::vm::error::unexpected_type()));
        array.reduce_right(&callback(Any::view_argument(args, 1)), args.present(2))
    })
}
