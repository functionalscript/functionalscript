use crate::vm::{
    Any, ToAny,
    lambda::{Member, OptionPropertyLambda, PropertyLambda, Region},
};

impl Any {
    /// The internal member-presence query. Both operands are established
    /// before lookup; this performs the optional member-call guard without
    /// evaluating call arguments or checking that the answer is callable.
    pub fn member_present(self, key: Self, runtime: &Self) -> Result<Self, Self> {
        Member::new(self, key)?
            .is_nullish(runtime)
            .map(|absent| (!absent).to_any())
    }

    /// The EDAG's `.` node, `['.', receiver, key]` or with a continuation,
    /// `['.', receiver, key, k]`: the property step, as a chain a
    /// continuation may follow (`fjs/edag/README.md`, Chains).
    /// `dot(a, key).end()` is `a.b`, the one spelling of the node whether
    /// or not a continuation follows, and the one property read `nanvm-lib`
    /// has; `dot(a, key).end_call(&runtime, args)` is the method call
    /// `a.b(...args)`, the property called on its receiver, the runtime
    /// value asked for the body of a name the receiver does not own. The
    /// key is a value: `a[k]` evaluates both operands whatever they are.
    ///
    /// A nullish receiver throws here, before any continuation's arguments
    /// — the throw waits in the lambda until `end` or `end_call` surfaces
    /// it, so `a.b(...c)` on a nullish `a` throws with `c` untouched. What
    /// a live step reads or calls is [`Member`]'s.
    pub fn dot(self, key: Self) -> PropertyLambda {
        PropertyLambda(Member::new(self, key))
    }

    /// The EDAG's `?.` node, `['?.', receiver, key, k]`: `a?.b`, opening a
    /// short-circuit region. A nullish receiver skips the key and the rest
    /// of the chain — `u?.[todo()]` never calls `todo` — which is why the
    /// key is a thunk. Any other receiver takes the step `dot` takes.
    pub fn option_dot(self, key: impl FnOnce() -> Result<Self, Self>) -> OptionPropertyLambda {
        OptionPropertyLambda(Region::Live(self).option_dot(key))
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::Function;
    use crate::vm::{Any, Nullish, ToAny, ToArray, ToObject, error};

    #[test]
    fn known_string_call_respects_chain_guards_and_own_properties() {
        let key = || Any::from(crate::vm::String::from_utf8("charCodeAt"));
        let runtime = Any::undefined();
        let skipped = Any::undefined()
            .option_dot(|| Ok(key()))
            .member_char_code_at()
            .call(&runtime, || panic!("skipped arguments"))
            .end();
        assert_eq!(skipped, Ok(Any::undefined()));
        let text = Any::from(crate::vm::String::from_utf8("abc"));
        assert_eq!(
            text.dot(key())
                .member_char_code_at()
                .end_call(&runtime, || Ok([1.0.to_any()].to_array().to_any())),
            Ok(98.0.to_any())
        );
        let object = [(crate::vm::String::from_utf8("charCodeAt"), Any::undefined())]
            .to_object()
            .to_any();
        assert_eq!(
            object
                .dot(key())
                .member_char_code_at()
                .option_call(&runtime, || panic!("absent callee"))
                .end(),
            Ok(Any::undefined())
        );
    }

    #[test]
    fn nullish_receiver_throws() {
        assert_eq!(
            Any::undefined().dot(0.0.to_any()).end(),
            Err(error::nullish_to_object())
        );
        assert_eq!(
            Nullish::Null
                .to_any()
                .dot(crate::vm::String::from_utf8("a").into())
                .end(),
            Err(error::nullish_to_object())
        );
    }

    /// The dispatch wiring itself, as opposed to `Array::member_access`'s
    /// own behavior, which is tested in `vm/member_access.rs` and
    /// `vm/array/member_access.rs`.
    #[test]
    fn array_receiver_dispatches_to_array_member_access() {
        let array: Any = [10.0.to_any(), 20.0.to_any()].to_array().to_any();
        assert_eq!(array.clone().dot(1.0.to_any()).end(), Ok(20.0.to_any()));
        assert_eq!(array.dot(2.0.to_any()).end(), Ok(Any::undefined()));
    }

    /// The dispatch wiring itself, as opposed to `String::member_access`'s
    /// own behavior, which is tested in `vm/member_access.rs` and
    /// `vm/string/member_access.rs`.
    #[test]
    fn string_receiver_dispatches_to_string_member_access() {
        let s: Any = crate::vm::String::from_utf8("ab").into();
        assert_eq!(
            s.clone().dot(1.0.to_any()).end(),
            Ok(crate::vm::String::from_utf8("b").into())
        );
        assert_eq!(s.dot(2.0.to_any()).end(), Ok(Any::undefined()));
    }

    /// The dispatch wiring itself, as opposed to `Object::member_access`'s
    /// own behavior, which is tested in `vm/object/member_access.rs`.
    #[test]
    fn object_receiver_dispatches_to_object_member_access() {
        let object: Any = [(crate::vm::String::from_utf8("a"), 1.0.to_any())]
            .to_object()
            .to_any();
        assert_eq!(
            object
                .clone()
                .dot(crate::vm::String::from_utf8("a").into())
                .end(),
            Ok(1.0.to_any())
        );
        assert_eq!(
            object.dot(crate::vm::String::from_utf8("b").into()).end(),
            Ok(Any::undefined())
        );
    }

    /// The dispatch wiring itself, as opposed to `Function::member_access`'s
    /// own behavior, which is tested in `vm/function/member_access.rs`.
    #[test]
    fn function_receiver_dispatches_to_function_member_access() {
        let f: Any =
            Function::static_function(|_, _| Ok(Any::undefined()), 0, [].to_array(), None).to_any();
        assert_eq!(
            f.clone()
                .dot(crate::vm::String::from_utf8("length").into())
                .end(),
            Ok(0.0.to_any())
        );
        assert_eq!(
            f.dot(crate::vm::String::from_utf8("a").into()).end(),
            Ok(Any::undefined())
        );
    }

    /// `Number`, `Boolean` and `BigInt` receivers have no own properties at
    /// all, so every key on one reads `undefined` — the same fallback
    /// `Any::entry` has.
    #[test]
    fn primitive_receiver_has_no_properties() {
        assert_eq!(1.0.to_any().dot(0.0.to_any()).end(), Ok(Any::undefined()));
        assert_eq!(
            true.to_any()
                .dot(crate::vm::String::from_utf8("length").into())
                .end(),
            Ok(Any::undefined())
        );
    }

    /// The node's own key is inside the region it opens: skipped on a
    /// nullish receiver, evaluated on any other.
    #[test]
    fn option_dot_guards_the_key() {
        let object: Any = [(crate::vm::String::from_utf8("a"), 1.0.to_any())]
            .to_object()
            .to_any();
        assert_eq!(
            Any::undefined()
                .option_dot(|| Err(crate::vm::String::from_utf8("boom").into()))
                .end(),
            Ok(Any::undefined())
        );
        assert_eq!(
            object
                .clone()
                .option_dot(|| Ok(crate::vm::String::from_utf8("a").into()))
                .end(),
            Ok(1.0.to_any())
        );
        assert_eq!(
            object
                .option_dot(|| Err(crate::vm::String::from_utf8("boom").into()))
                .end(),
            Err(crate::vm::String::from_utf8("boom").into())
        );
    }
}
