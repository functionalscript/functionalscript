use crate::vm::{Any, Array, Function, IVm};

impl<A: IVm> Any<A> {
    /// Call a function with argument slots borrowed from the caller.
    pub fn call_slice(self, args: &[Self]) -> Result<Self, Self> {
        Function::try_from(self)?.call_slice(args)
    }

    pub fn argument(args: &[Self], index: usize) -> Self {
        args.get(index).cloned().unwrap_or_else(Self::undefined)
    }

    /// A rest binding owns a fresh array, including when the tail is empty.
    pub fn rest(args: &[Self], start: usize) -> Array<A> {
        Array::from_slice(args.get(start..).unwrap_or_default())
    }

    /// The EDAG's `()` (`['()', callee, args]`): `callee(...args)`, the
    /// second operand spread. Both operands are values, as every EDAG
    /// operand is: the callee a function and the arguments an array, and
    /// either being anything else throws — the `TypeError` JavaScript throws
    /// for calling what is not a function, or for spreading what is not
    /// iterable — through the conversions `TryFrom<Any<A>>` already makes.
    /// The result, answered or thrown, is the function's own
    /// ([`IFunction::call`](crate::vm::IFunction::call)).
    pub fn call(self, args: Any<A>) -> Result<Any<A>, Any<A>> {
        Function::try_from(self)?.call(Array::try_from(args)?)
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::test::function::identity;
    use crate::{
        naive::Naive,
        vm::{Any, Function, IVm, Nullish, ToAny, ToArray, error, unstable::f64_any},
    };

    type A = Naive;

    #[test]
    fn missing_slots_and_escaping_rest() {
        let source = [1.0.to_any(), 2.0.to_any()].to_array();
        let slots = source.as_slice();
        assert_eq!(Any::argument(slots, 2), Any::<A>::undefined());
        assert!(Any::rest(slots, 3).as_slice().is_empty());
        let rest = Any::rest(slots, 0);
        assert_ne!(rest, source);
        drop(source);
        assert_eq!(rest.as_slice(), &[1.0.to_any(), 2.0.to_any()]);
    }

    #[test]
    fn calls_with_the_arguments() {
        let args: Any<A> = [
            f64_any(0x3ff0_0000_0000_0000),
            f64_any(0x4000_0000_0000_0000),
        ]
        .to_array()
        .to_any();
        assert_eq!(identity().call(args.clone()), Ok(args));
    }

    /// The code receives the function value it is the code of: answered as
    /// a value, it is the very function that was called.
    #[test]
    fn code_receives_itself() {
        let f: Any<A> = A::static_function(
            |self_, _| Ok(Function::new(self_.clone()).to_any()),
            0,
            [].to_array(),
            None,
        )
        .to_any();
        assert_eq!(f.clone().call([].to_array().to_any()), Ok(f));
    }

    #[test]
    fn a_non_function_callee_throws() {
        let callee: Any<A> = f64_any(0x3ff0_0000_0000_0000);
        assert_eq!(
            callee.call([].to_array().to_any()),
            Err(error::unexpected_type())
        );
    }

    #[test]
    fn non_array_arguments_throw() {
        assert_eq!(
            identity().call(Nullish::Null.to_any()),
            Err(error::unexpected_type())
        );
    }
}
