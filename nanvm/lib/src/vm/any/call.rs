use crate::vm::{Any, Array, Function, IVm};

impl<A: IVm> Any<A> {
    /// The EDAG's `()` (`['()', callee, args]`): `callee(...args)`, the
    /// second operand spread. Both operands are values, as every EDAG
    /// operand is: the callee a function and the arguments an array, and
    /// either being anything else throws — the `TypeError` JavaScript throws
    /// for calling what is not a function, or for spreading what is not
    /// iterable — through the conversions `TryFrom<Any<A>>` already makes.
    /// The result, answered or thrown, is the function's own
    /// ([`IFunction::call`](crate::vm::IFunction::call)).
    pub fn call(self, args: Any<A>) -> Any<A> {
        let f = Function::try_from(self).unwrap_or_else(|e| crate::vm::throw(e));
        f.call(Array::try_from(args).unwrap_or_else(|e| crate::vm::throw(e)))
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::test::function::identity;
    use crate::{
        naive::Naive,
        vm::{
            Any, Function, IVm, Nullish, ToAny, ToArray, error, test::assert_throws,
            unstable::f64_any,
        },
    };

    type A = Naive;

    #[test]
    fn calls_with_the_arguments() {
        let args: Any<A> = [
            f64_any(0x3ff0_0000_0000_0000),
            f64_any(0x4000_0000_0000_0000),
        ]
        .to_array()
        .to_any();
        assert_eq!(identity().call(args.clone()), args);
    }

    /// The code receives the function value it is the code of: answered as
    /// a value, it is the very function that was called.
    #[test]
    fn code_receives_itself() {
        let f: Any<A> = A::static_function(
            |self_, _| Function::new(self_.clone()).to_any(),
            0,
            [].to_array(),
            None,
        )
        .to_any();
        assert_eq!(f.clone().call([].to_array().to_any()), f);
    }

    #[test]
    fn a_non_function_callee_throws() {
        let callee: Any<A> = f64_any(0x3ff0_0000_0000_0000);
        assert_throws(
            || callee.call([].to_array().to_any()),
            error::unexpected_type(),
        );
    }

    #[test]
    fn non_array_arguments_throw() {
        assert_throws(
            || identity().call(Nullish::Null.to_any()),
            error::unexpected_type(),
        );
    }
}
