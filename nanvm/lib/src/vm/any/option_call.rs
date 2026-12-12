use crate::vm::{Any, IVm, lambda::OptionLambda};

impl<A: IVm> Any<A> {
    /// The EDAG's `?.()` node, `['?.()', callee, args, k]`: `a?.(...args)`,
    /// opening a short-circuit region. A nullish callee skips the arguments
    /// and the rest of the chain, which is why they are a thunk; any other
    /// callee has them evaluated first and is then called as `Any::call`
    /// calls it — `1?.(...args)` is the `TypeError` `1(...args)` is, after
    /// the arguments.
    pub fn option_call(self, args: impl FnOnce() -> Self) -> OptionLambda<A> {
        OptionLambda((!self.is_nullish()).then(|| self.call(args())))
    }
}

#[cfg(test)]
mod tests {
    use crate::{
        naive::Naive,
        vm::{Any, IVm, Nullish, ToAny, ToArray, error, test::assert_throws},
    };

    type A = Naive;

    fn args() -> Any<A> {
        [7.0.to_any()].to_array().to_any()
    }

    #[test]
    fn calls_a_function() {
        let identity: Any<A> =
            A::static_function(|_, args| args.to_any(), 0, [].to_array(), None).to_any();
        let a = args();
        assert_eq!(identity.option_call(|| a.clone()).end(), a);
    }

    /// A nullish callee skips the arguments and answers `undefined`.
    #[test]
    fn nullish_callee_skips() {
        assert_eq!(
            Nullish::Null
                .to_any::<A>()
                .option_call(|| Any::<A>::throw("boom".into()))
                .end(),
            Any::undefined()
        );
    }

    /// The guard is against a nullish callee, not a non-callable one: `1`
    /// passes it, the arguments run, and then the call throws.
    #[test]
    fn non_callable_callee_throws_after_the_arguments() {
        assert_throws(
            || {
                1.0.to_any::<A>()
                    .option_call(|| Any::<A>::throw("boom".into()))
                    .end()
            },
            "boom".into(),
        );
        assert_throws(
            || 1.0.to_any::<A>().option_call(args).end(),
            error::unexpected_type(),
        );
    }
}
