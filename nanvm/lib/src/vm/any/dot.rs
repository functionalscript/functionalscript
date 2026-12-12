use crate::vm::{
    Any, IVm, ToAny,
    lambda::{Member, OptionPropertyLambda, PropertyLambda},
};

impl<A: IVm> Any<A> {
    /// The internal member-presence query. Both operands are established
    /// before lookup; this performs the optional member-call guard without
    /// evaluating call arguments or checking that the answer is callable.
    pub fn member_present(self, key: Self, runtime: &Self) -> Self {
        (!Member::new(self, key).is_nullish(runtime)).to_any()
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
    /// A nullish receiver throws here, before the continuation can
    /// evaluate its arguments.
    pub fn dot(self, key: Self) -> PropertyLambda<A> {
        PropertyLambda(Member::new(self, key))
    }

    /// The EDAG's `?.` node, `['?.', receiver, key, k]`: `a?.b`, opening a
    /// short-circuit region. A nullish receiver skips the key and the rest
    /// of the chain — `u?.[todo()]` never calls `todo` — which is why the
    /// key is a thunk. Any other receiver takes the step `dot` takes.
    pub fn option_dot(self, key: impl FnOnce() -> Self) -> OptionPropertyLambda<A> {
        OptionPropertyLambda((!self.is_nullish()).then(|| Member::new(self, key())))
    }
}

#[cfg(test)]
mod tests {
    use crate::{
        naive::Naive,
        vm::{Any, IVm, Nullish, ToAny, ToArray, ToObject, error, test::assert_throws},
    };

    type A = Naive;

    #[test]
    fn nullish_receiver_throws() {
        assert_throws(
            || Any::<A>::undefined().dot(0.0.to_any()),
            error::nullish_to_object(),
        );
        assert_throws(
            || Nullish::Null.to_any::<A>().dot("a".into()),
            error::nullish_to_object(),
        );
    }

    /// The dispatch wiring itself, as opposed to `Array::member_access`'s
    /// own behavior, which is tested in `vm/member_access.rs` and
    /// `vm/array/member_access.rs`.
    #[test]
    fn array_receiver_dispatches_to_array_member_access() {
        let array: Any<A> = [10.0.to_any(), 20.0.to_any()].to_array().to_any();
        assert_eq!(array.clone().dot(1.0.to_any()).end(), 20.0.to_any());
        assert_eq!(array.dot(2.0.to_any()).end(), Any::undefined());
    }

    /// The dispatch wiring itself, as opposed to `String::member_access`'s
    /// own behavior, which is tested in `vm/member_access.rs` and
    /// `vm/string/member_access.rs`.
    #[test]
    fn string_receiver_dispatches_to_string_member_access() {
        let s: Any<A> = "ab".into();
        assert_eq!(s.clone().dot(1.0.to_any()).end(), "b".into());
        assert_eq!(s.dot(2.0.to_any()).end(), Any::undefined());
    }

    /// The dispatch wiring itself, as opposed to `Object::member_access`'s
    /// own behavior, which is tested in `vm/object/member_access.rs`.
    #[test]
    fn object_receiver_dispatches_to_object_member_access() {
        let object: Any<A> = [("a".into(), 1.0.to_any())].to_object().to_any();
        assert_eq!(object.clone().dot("a".into()).end(), 1.0.to_any());
        assert_eq!(object.dot("b".into()).end(), Any::undefined());
    }

    /// The dispatch wiring itself, as opposed to `Function::member_access`'s
    /// own behavior, which is tested in `vm/function/member_access.rs`.
    #[test]
    fn function_receiver_dispatches_to_function_member_access() {
        let f: Any<A> =
            A::static_function(|_, _| Any::undefined(), 0, [].to_array(), None).to_any();
        assert_eq!(f.clone().dot("length".into()).end(), 0.0.to_any());
        assert_eq!(f.dot("a".into()).end(), Any::undefined());
    }

    /// `Number`, `Boolean` and `BigInt` receivers have no own properties at
    /// all, so every key on one reads `undefined` — the same fallback
    /// `Any::entry` has.
    #[test]
    fn primitive_receiver_has_no_properties() {
        assert_eq!(1.0.to_any::<A>().dot(0.0.to_any()).end(), Any::undefined());
        assert_eq!(
            true.to_any::<A>().dot("length".into()).end(),
            Any::undefined()
        );
    }

    /// The node's own key is inside the region it opens: skipped on a
    /// nullish receiver, evaluated on any other.
    #[test]
    fn option_dot_guards_the_key() {
        let object: Any<A> = [("a".into(), 1.0.to_any())].to_object().to_any();
        assert_eq!(
            Any::<A>::undefined()
                .option_dot(|| Any::<A>::throw("boom".into()))
                .end(),
            Any::undefined()
        );
        assert_eq!(object.clone().option_dot(|| "a".into()).end(), 1.0.to_any());
        assert_throws(
            || object.option_dot(|| Any::<A>::throw("boom".into())).end(),
            "boom".into(),
        );
    }
}
