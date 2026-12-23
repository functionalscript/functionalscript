use crate::vm::{Any, OptionLambda};

impl Any {
    /// The EDAG's `?.()` node, `['?.()', callee, args, k]`: `a?.(...args)`,
    /// opening a short-circuit region. A nullish callee skips the arguments
    /// and the rest of the chain, which is why they are a thunk; any other
    /// callee has them evaluated first and is then called as `Any::call`
    /// calls it — `1?.(...args)` is the `TypeError` `1(...args)` is, after
    /// the arguments.
    pub fn option_call(self, args: impl FnOnce() -> Self) -> OptionLambda {
        OptionLambda(if self.is_nullish() {
            None
        } else {
            Some(self.view().call(args()))
        })
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::Function;
    use crate::vm::{Any, Array, Nullish, String, ToAny, ToArray, error};

    fn args() -> Any {
        [7.0.to_any()].to_array().to_any()
    }

    #[test]
    fn calls_a_function() {
        let identity: Any =
            Function::static_function(|_, args| args.to_array().to_any(), 0, [].to_array(), None)
                .to_any();
        let answer = Array::try_from(identity.option_call(args).end()).unwrap();
        assert_eq!(answer.as_slice(), [7.0.to_any().view()]);
    }

    /// A nullish callee skips the arguments and answers `undefined`.
    #[test]
    fn nullish_callee_skips() {
        assert_eq!(
            Nullish::Null
                .to_any()
                .option_call(|| crate::vm::throw(String::from_utf8("boom").into()))
                .end(),
            Any::undefined()
        );
    }

    /// The guard is against a nullish callee, not a non-callable one: `1`
    /// passes it, the arguments run, and then the call throws.
    #[test]
    fn non_callable_callee_throws_after_the_arguments() {
        crate::vm::test::assert_throws(
            || {
                1.0.to_any()
                    .option_call(|| crate::vm::throw(String::from_utf8("boom").into()))
                    .end()
            },
            String::from_utf8("boom").into(),
        );
        crate::vm::test::assert_throws(
            || 1.0.to_any().option_call(args).end(),
            error::unexpected_type(),
        );
    }
}
