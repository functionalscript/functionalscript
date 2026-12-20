use crate::vm::{
    Any, Index, MemberFunction, ToAny, ViewAny,
    lambda::{KnownProperty, Member, OptionPropertyLambda, PropertyLambda, member::PropertyKey},
};

impl Any {
    /// Keep a computed receiver when a chain must outlive its expression.
    pub fn known_dot(self, descriptor: &'static MemberFunction) -> KnownProperty<'static> {
        KnownProperty::kept(Some(self), descriptor)
    }

    pub fn option_known_dot(self, descriptor: &'static MemberFunction) -> KnownProperty<'static> {
        KnownProperty::kept((!self.is_nullish()).then_some(self), descriptor)
    }
}

impl<'a> ViewAny<'a> {
    pub fn known_member_present(self, descriptor: &'static MemberFunction) -> Any {
        (!descriptor.bind(self).is_nullish()).into()
    }

    pub fn known_dot(self, descriptor: &'static MemberFunction) -> KnownProperty<'a> {
        KnownProperty::borrowed(Some(descriptor.bind(self)))
    }

    pub fn option_known_dot(self, descriptor: &'static MemberFunction) -> KnownProperty<'a> {
        if self.is_nullish() {
            KnownProperty::borrowed(None)
        } else {
            KnownProperty::borrowed(Some(descriptor.bind(self)))
        }
    }
}

/// A chain sees its receiver where the caller holds it: a read only looks
/// at it.
impl<'a> ViewAny<'a> {
    /// The internal member-presence query. Both operands are established
    /// before lookup; this performs the optional member-call guard without
    /// evaluating call arguments or checking that the answer is callable.
    pub fn member_present_key(self, key: Any, runtime: ViewAny<'_>) -> Any {
        (!Member::new(self, key).is_nullish(runtime)).to_any()
    }

    /// Test an optional member call without evaluating its arguments.
    pub fn member_present_index(self, key: Index, runtime: ViewAny<'_>) -> Any {
        (!Member::new(self, key).is_nullish(runtime)).to_any()
    }

    /// The EDAG's `.` node, `['.', receiver, key]` or with a continuation,
    /// `['.', receiver, key, k]`: the property step, as a chain a
    /// continuation may follow (`fjs/edag/README.md`, Chains).
    /// `a.dot_key(key).end()` is `a.b`, the one spelling of the node whether
    /// or not a continuation follows. `a.dot_key(key).end_call(runtime, args)`
    /// is the method call
    /// `a.b(...args)`, the property called on its receiver, the runtime
    /// value asked for the body of a name the receiver does not own.
    /// Hosts can supply a value key here. Compiled scopes supply an
    /// [`Index`] to [`Self::dot_index`] for the same step, and read a
    /// property no step follows where it lives, with [`Self::dot`].
    ///
    /// A nullish receiver throws before any continuation arguments run.
    pub fn dot_key(self, key: Any) -> PropertyLambda<'a> {
        PropertyLambda(Member::new(self, key))
    }

    /// A dynamic key held by the caller through the member call.
    pub fn dot_view<'k>(self, key: ViewAny<'k>) -> PropertyLambda<'a, ViewAny<'k>> {
        PropertyLambda(Member::new(self, key))
    }

    /// A compiled property step keeps its typed index until the read.
    pub fn dot_index(self, key: Index) -> PropertyLambda<'a, Index> {
        PropertyLambda(Member::new(self, key))
    }

    /// The EDAG's `?.` node, `['?.', receiver, key, k]`: `a?.b`, opening a
    /// short-circuit region. A nullish receiver skips the key and the rest
    /// of the chain — `u?.[todo()]` never calls `todo` — which is why the
    /// key is a thunk. Any other receiver takes the step `dot_key` takes.
    pub fn option_dot_key(self, key: impl FnOnce() -> Any) -> OptionPropertyLambda<'a> {
        self.optional_property(key)
    }

    /// Borrow a dynamic key only on the live path.
    pub fn option_dot_view<'k>(
        self,
        key: impl FnOnce() -> ViewAny<'k>,
    ) -> OptionPropertyLambda<'a, ViewAny<'k>> {
        self.optional_property(key)
    }

    /// As with `option_dot_key`, a skipped chain never computes the key.
    pub fn option_dot_index(self, key: impl FnOnce() -> Index) -> OptionPropertyLambda<'a, Index> {
        self.optional_property(key)
    }

    fn optional_property<K: PropertyKey>(
        self,
        key: impl FnOnce() -> K,
    ) -> OptionPropertyLambda<'a, K> {
        OptionPropertyLambda::open(if self.is_nullish() {
            None
        } else {
            Some(Member::new(self, key()))
        })
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{
        Any, BigInt, Function, Index, Nullish, String, ToAny, ToArray, ToObject, error,
        known_strings,
        test::function::{no_args, returns},
    };

    #[test]
    fn compiled_index_preserves_optional_evaluation_order() {
        let nested = [[true.to_any()].to_array().to_any()].to_array().to_any();
        assert_eq!(
            Any::undefined()
                .view()
                .option_dot_index(|| panic!("skipped key"))
                .dot_index(|| panic!("skipped continuation"))
                .end(),
            Any::undefined()
        );
        assert_eq!(
            nested
                .view()
                .option_dot_index(|| Index::Element(0))
                .dot_index(|| Index::Number(BigInt::from(0u64).to_any().number_value()))
                .end(),
            true.to_any()
        );
        crate::vm::test::assert_throws(
            || {
                nested
                    .view()
                    .option_dot_index(|| crate::vm::throw(false.to_any()))
                    .dot_index(|| panic!("thrown key"))
                    .end()
            },
            false.to_any(),
        );
        crate::vm::test::assert_throws(
            || {
                Any::undefined()
                    .view()
                    .dot_index(Index::Element(0))
                    .end_call(Any::undefined().view(), || panic!("unreached arguments"))
            },
            error::nullish_to_object(),
        );
    }

    #[test]
    fn compiled_index_resolves_own_properties_before_methods() {
        let name = Index::String(&known_strings::TO_STRING);
        let rt = Any::undefined();
        let object = [(
            String::from_static(&known_strings::TO_STRING),
            Any::undefined(),
        )]
        .to_object()
        .to_any();
        assert_eq!(
            object.view().member_present_index(name, rt.view()),
            false.to_any()
        );
        assert_eq!(
            object
                .view()
                .dot_index(name)
                .option_call(rt.view(), || panic!("absent method"))
                .end(),
            Any::undefined()
        );
        assert_eq!(
            true.to_any()
                .view()
                .dot_index(name)
                .end_call(rt.view(), no_args),
            String::from_static(&known_strings::TRUE).into()
        );
        let array = [returns([true.to_any()].to_array().to_any())]
            .to_array()
            .to_any();
        assert_eq!(
            array
                .view()
                .dot_index(Index::Element(0))
                .option_call(rt.view(), no_args)
                .dot_index(|| Index::Element(0))
                .end(),
            true.to_any()
        );
    }

    #[test]
    fn known_string_call_respects_chain_guards_and_own_properties() {
        let method = &crate::vm::member_functions::CHAR_CODE_AT;
        let skipped = Any::undefined()
            .option_known_dot(method)
            .call::<[Any; 0]>(|| panic!("skipped arguments"))
            .end();
        assert_eq!(skipped, Any::undefined());
        let text = Any::from(crate::vm::String::from_utf8("abc"));
        assert_eq!(
            text.known_dot(method).end_call(|| [1.0.to_any()]),
            98.0.to_any()
        );
        let object = [(crate::vm::String::from_utf8("charCodeAt"), Any::undefined())]
            .to_object()
            .to_any();
        assert_eq!(
            object
                .known_dot(method)
                .option_call::<[Any; 0]>(|| panic!("absent callee"))
                .end(),
            Any::undefined()
        );
    }

    #[test]
    fn descriptor_resolves_an_own_property_before_the_object_slot() {
        use crate::vm::member_functions;
        let key = String::from_static(&known_strings::TO_STRING);
        let method = &member_functions::TO_STRING;
        let own = |v| [(key.clone(), v)].to_object().to_any();
        let missing = own(Any::undefined());
        assert_eq!(missing.view().known_member_present(method), false.into());
        assert_eq!(
            missing
                .known_dot(method)
                .option_call::<[Any; 0]>(|| panic!("skipped"))
                .end(),
            Any::undefined()
        );
        let value = own(crate::vm::test::function::returns(7.0.into()));
        assert_eq!(value.known_dot(method).end_call(|| []), 7.0.into());
        // A present, noncallable property still evaluates arguments first.
        crate::vm::test::assert_throws(
            || {
                own(1.0.into())
                    .known_dot(method)
                    .option_call::<[Any; 0]>(|| crate::vm::throw(2.0.into()))
                    .end()
            },
            2.0.into(),
        );
        // Closing a skipped region before the call also evaluates its arguments.
        crate::vm::test::assert_throws(
            || {
                Any::undefined()
                    .option_known_dot(method)
                    .end_call::<[Any; 0]>(|| crate::vm::throw(3.0.into()))
            },
            3.0.into(),
        );
    }

    #[test]
    fn compiled_reduction_preserves_argument_presence_and_error_identity() {
        use crate::vm::member_functions;
        let reduce = || [].to_array().to_any().known_dot(&member_functions::REDUCE);
        let callback = crate::vm::test::function::identity();
        crate::vm::test::assert_throws(
            || reduce().end_call(|| [callback.clone()]),
            String::from_static(&known_strings::EMPTY_REDUCTION).into(),
        );
        assert_eq!(
            reduce().end_call(|| [callback, Any::undefined()]),
            Any::undefined()
        );
    }

    #[test]
    fn nullish_receiver_throws() {
        crate::vm::test::assert_throws(
            || Any::undefined().view().dot_key(0.0.to_any()).end(),
            error::nullish_to_object(),
        );
        crate::vm::test::assert_throws(
            || {
                Nullish::Null
                    .to_any()
                    .view()
                    .dot_key(String::from_utf8("a").into())
                    .end()
            },
            error::nullish_to_object(),
        );
    }

    /// The dispatch wiring itself, as opposed to `Array::member_access`'s
    /// own behavior, which is tested in `vm/member_access.rs` and
    /// `vm/array/member_access.rs`.
    #[test]
    fn array_receiver_dispatches_to_array_member_access() {
        let array: Any = [10.0.to_any(), 20.0.to_any()].to_array().to_any();
        assert_eq!(
            array.clone().view().dot_key(1.0.to_any()).end(),
            20.0.to_any()
        );
        assert_eq!(array.view().dot_key(2.0.to_any()).end(), Any::undefined());
    }

    /// The dispatch wiring itself, as opposed to `String::member_access`'s
    /// own behavior, which is tested in `vm/member_access.rs` and
    /// `vm/string/member_access.rs`.
    #[test]
    fn string_receiver_dispatches_to_string_member_access() {
        let s: Any = String::from_utf8("ab").into();
        assert_eq!(
            s.clone().view().dot_key(1.0.to_any()).end(),
            String::from_utf8("b").into()
        );
        assert_eq!(s.view().dot_key(2.0.to_any()).end(), Any::undefined());
    }

    /// The dispatch wiring itself, as opposed to `Object::member_access`'s
    /// own behavior, which is tested in `vm/object/member_access.rs`.
    #[test]
    fn object_receiver_dispatches_to_object_member_access() {
        let object: Any = [(String::from_utf8("a"), 1.0.to_any())]
            .to_object()
            .to_any();
        assert_eq!(
            object
                .clone()
                .view()
                .dot_key(String::from_utf8("a").into())
                .end(),
            1.0.to_any()
        );
        assert_eq!(
            object.view().dot_key(String::from_utf8("b").into()).end(),
            Any::undefined()
        );
    }

    /// The dispatch wiring itself, as opposed to `Function::member_access`'s
    /// own behavior, which is tested in `vm/function/member_access.rs`.
    #[test]
    fn function_receiver_dispatches_to_function_member_access() {
        let f: Any =
            Function::static_function(|_, _| Any::undefined(), 0, [].to_array(), None).to_any();
        assert_eq!(
            f.clone()
                .view()
                .dot_key(String::from_utf8("length").into())
                .end(),
            0.0.to_any()
        );
        assert_eq!(
            f.view().dot_key(String::from_utf8("a").into()).end(),
            Any::undefined()
        );
    }

    /// `Number`, `Boolean` and `BigInt` receivers have no own properties at
    /// all, so every key on one reads `undefined` — the same fallback
    /// `Any::entry` has.
    #[test]
    fn primitive_receiver_has_no_properties() {
        assert_eq!(
            1.0.to_any().view().dot_key(0.0.to_any()).end(),
            Any::undefined()
        );
        assert_eq!(
            true.to_any()
                .view()
                .dot_key(String::from_utf8("length").into())
                .end(),
            Any::undefined()
        );
    }

    /// The node's own key is inside the region it opens: skipped on a
    /// nullish receiver, evaluated on any other.
    #[test]
    fn option_dot_guards_the_key() {
        let object: Any = [(String::from_utf8("a"), 1.0.to_any())]
            .to_object()
            .to_any();
        assert_eq!(
            Any::undefined()
                .view()
                .option_dot_key(|| crate::vm::throw(String::from_utf8("boom").into()))
                .end(),
            Any::undefined()
        );
        assert_eq!(
            object
                .clone()
                .view()
                .option_dot_key(|| String::from_utf8("a").into())
                .end(),
            1.0.to_any()
        );
        crate::vm::test::assert_throws(
            || {
                object
                    .view()
                    .option_dot_key(|| crate::vm::throw(String::from_utf8("boom").into()))
                    .end()
            },
            String::from_utf8("boom").into(),
        );
    }
}
