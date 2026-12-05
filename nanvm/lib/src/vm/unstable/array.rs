use crate::vm::{Any, Array, Function, IVm, StaticCode, ToAny};

/// An implementation captured by the generated runtime's common member
/// wrappers. Each receives the array and callback as its first two arguments.
/// The wrappers own receiver checks, binding and observable function text.
fn body<A: IVm>(code: StaticCode<A>) -> Any<A> {
    A::static_function(code, 2, Array::default(), None).to_any()
}

/// The Rust implementation of the common array map body.
pub fn array_map_body<A: IVm>() -> Any<A> {
    body(|_, args| {
        let array = Array::try_from(Any::argument(args, 0))?;
        Ok(array.map(Any::argument(args, 1))?.to_any())
    })
}

/// The Rust implementation of the common left-to-right reduction.
pub fn array_reduce_body<A: IVm>() -> Any<A> {
    body(|_, args| {
        let array = Array::try_from(Any::argument(args, 0))?;
        array.reduce(
            &Function::try_from(Any::argument(args, 1))?,
            args.get(2).cloned(),
        )
    })
}

/// The Rust implementation of the common right-to-left reduction.
pub fn array_reduce_right_body<A: IVm>() -> Any<A> {
    body(|_, args| {
        let array = Array::try_from(Any::argument(args, 0))?;
        array.reduce_right(
            &Function::try_from(Any::argument(args, 1))?,
            args.get(2).cloned(),
        )
    })
}
