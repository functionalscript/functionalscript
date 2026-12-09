use crate::vm::{
    Any,
    lambda::{OptionLambda, Region},
};

impl Any {
    /// The EDAG's `?.()` node, `['?.()', callee, args, k]`: `a?.(...args)`,
    /// opening a short-circuit region. A nullish callee skips the arguments
    /// and the rest of the chain, which is why they are a thunk; any other
    /// callee has them evaluated first and is then called as `Any::call`
    /// calls it — `1?.(...args)` is the `TypeError` `1(...args)` is, after
    /// the arguments.
    pub fn option_call(self, args: impl FnOnce() -> Result<Self, Self>) -> OptionLambda {
        OptionLambda(Region::Live(self).option_call_value(args))
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::Function;
    use crate::vm::{Any, Nullish, ToAny, ToArray, error};

    fn args() -> Result<Any, Any> {
        Ok([7.0.to_any()].to_array().to_any())
    }

    #[test]
    fn calls_a_function() {
        let identity: Any =
            Function::host_function(|_, args| Ok(args.to_any()), 0, [].to_array(), None).to_any();
        let a = args().unwrap();
        assert_eq!(identity.option_call(|| Ok(a.clone())).end(), Ok(a));
    }

    /// A nullish callee skips the arguments and answers `undefined`.
    #[test]
    fn nullish_callee_skips() {
        assert_eq!(
            Nullish::Null
                .to_any()
                .option_call(|| Err(crate::vm::String::from_utf8("boom").into()))
                .end(),
            Ok(Any::undefined())
        );
    }

    /// The guard is against a nullish callee, not a non-callable one: `1`
    /// passes it, the arguments run, and then the call throws.
    #[test]
    fn non_callable_callee_throws_after_the_arguments() {
        assert_eq!(
            1.0.to_any()
                .option_call(|| Err(crate::vm::String::from_utf8("boom").into()))
                .end(),
            Err(crate::vm::String::from_utf8("boom").into())
        );
        assert_eq!(
            1.0.to_any().option_call(args).end(),
            Err(error::unexpected_type())
        );
    }
}
