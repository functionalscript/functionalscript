use std::borrow::Cow;

use crate::vm::{
    Any, Index, MemberFunction, ToAny,
    lambda::{
        KnownProperty, Member, OptionPropertyLambda, PropertyLambda, Region, member::PropertyKey,
    },
};

impl Any {
    /// The internal member-presence query. Both operands are established
    /// before lookup; this performs the optional member-call guard without
    /// evaluating call arguments or checking that the answer is callable.
    pub fn member_present(&self, key: Self, runtime: &Self) -> Result<Self, Self> {
        Member::new(Cow::Borrowed(self), key)?
            .is_nullish(runtime)
            .map(|absent| (!absent).to_any())
    }

    /// Test an optional member call without evaluating its arguments.
    pub fn member_present_index(&self, key: Index, runtime: &Self) -> Result<Self, Self> {
        Member::new(Cow::Borrowed(self), key)?
            .is_nullish(runtime)
            .map(|absent| (!absent).to_any())
    }

    pub fn known_member_present(self, descriptor: &'static MemberFunction) -> Result<Self, Self> {
        descriptor
            .bind(self)
            .map(|bound| (!bound.is_nullish()).into())
    }

    pub fn known_dot(self, descriptor: &'static MemberFunction) -> KnownProperty {
        KnownProperty(descriptor.bind(self).into())
    }

    pub fn option_known_dot(self, descriptor: &'static MemberFunction) -> KnownProperty {
        if self.is_nullish() {
            KnownProperty(Region::Skipped)
        } else {
            KnownProperty(descriptor.bind(self).into())
        }
    }

    /// The EDAG's `.` node, `['.', receiver, key]` or with a continuation,
    /// `['.', receiver, key, k]`: the property step, as a chain a
    /// continuation may follow (`fjs/edag/README.md`, Chains).
    /// `dot(a, key).end()` is `a.b`, the one spelling of the node whether
    /// or not a continuation follows. `dot(a, key).end_call(&runtime, args)`
    /// is the method call
    /// `a.b(...args)`, the property called on its receiver, the runtime
    /// value asked for the body of a name the receiver does not own.
    /// Hosts can supply a value key here. Compiled scopes supply an
    /// [`Index`] to [`Self::dot_index`] for the same step.
    ///
    /// A nullish receiver throws here, before any continuation's arguments
    /// — the throw waits in the lambda until `end` or `end_call` surfaces
    /// it, so `a.b(...c)` on a nullish `a` throws with `c` untouched. What
    /// a live step reads or calls is [`Member`]'s.
    ///
    /// The chain borrows the receiver: a read only looks at it.
    pub fn dot(&self, key: Self) -> PropertyLambda<'_> {
        PropertyLambda(Member::new(Cow::Borrowed(self), key))
    }

    /// A compiled property step keeps its typed index until the read.
    pub fn dot_index(&self, key: Index) -> PropertyLambda<'_, Index> {
        PropertyLambda(Member::new(Cow::Borrowed(self), key))
    }

    /// The EDAG's `?.` node, `['?.', receiver, key, k]`: `a?.b`, opening a
    /// short-circuit region. A nullish receiver skips the key and the rest
    /// of the chain — `u?.[todo()]` never calls `todo` — which is why the
    /// key is a thunk. Any other receiver takes the step `dot` takes.
    pub fn option_dot(&self, key: impl FnOnce() -> Result<Self, Self>) -> OptionPropertyLambda<'_> {
        self.optional_property(key)
    }

    /// As with `option_dot`, a skipped chain never computes the key.
    pub fn option_dot_index(
        &self,
        key: impl FnOnce() -> Result<Index, Self>,
    ) -> OptionPropertyLambda<'_, Index> {
        self.optional_property(key)
    }

    fn optional_property<K: PropertyKey>(
        &self,
        key: impl FnOnce() -> Result<K, Self>,
    ) -> OptionPropertyLambda<'_, K> {
        OptionPropertyLambda(if self.is_nullish() {
            Region::Skipped
        } else {
            key()
                .and_then(|k| Member::new(Cow::Borrowed(self), k))
                .into()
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
                .option_dot_index(|| panic!("skipped key"))
                .dot_index(|| panic!("skipped continuation"))
                .end(),
            Ok(Any::undefined())
        );
        assert_eq!(
            nested
                .option_dot_index(|| Ok(Index::Element(0)))
                .dot_index(|| Ok(Index::Number(BigInt::from(0u64).to_any().number_value()?)))
                .end(),
            Ok(true.to_any())
        );
        assert_eq!(
            nested
                .option_dot_index(|| Err(false.to_any()))
                .dot_index(|| panic!("thrown key"))
                .end(),
            Err(false.to_any())
        );
        assert_eq!(
            Any::undefined()
                .dot_index(Index::Element(0))
                .end_call(&Any::undefined(), || panic!("unreached arguments")),
            Err(error::nullish_to_object())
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
        assert_eq!(object.member_present_index(name, &rt), Ok(false.to_any()));
        assert_eq!(
            object
                .dot_index(name)
                .option_call(&rt, || panic!("absent method"))
                .end(),
            Ok(Any::undefined())
        );
        assert_eq!(
            true.to_any().dot_index(name).end_call(&rt, no_args),
            Ok(String::from_static(&known_strings::TRUE).into())
        );
        let array = [returns([true.to_any()].to_array().to_any())]
            .to_array()
            .to_any();
        assert_eq!(
            array
                .dot_index(Index::Element(0))
                .option_call(&rt, no_args)
                .dot_index(|| Ok(Index::Element(0)))
                .end(),
            Ok(true.to_any())
        );
    }

    #[test]
    fn known_string_call_respects_chain_guards_and_own_properties() {
        let method = &crate::vm::member_functions::CHAR_CODE_AT;
        let skipped = Any::undefined()
            .option_known_dot(method)
            .call::<[Any; 0]>(|| panic!("skipped arguments"))
            .end();
        assert_eq!(skipped, Ok(Any::undefined()));
        let text = Any::from(crate::vm::String::from_utf8("abc"));
        assert_eq!(
            text.known_dot(method).end_call(|| Ok([1.0.to_any()])),
            Ok(98.0.to_any())
        );
        let object = [(crate::vm::String::from_utf8("charCodeAt"), Any::undefined())]
            .to_object()
            .to_any();
        assert_eq!(
            object
                .known_dot(method)
                .option_call::<[Any; 0]>(|| panic!("absent callee"))
                .end(),
            Ok(Any::undefined())
        );
    }

    #[test]
    fn descriptor_resolves_an_own_property_before_the_object_slot() {
        use crate::vm::member_functions;
        let key = String::from_static(&known_strings::TO_STRING);
        let method = &member_functions::TO_STRING;
        let own = |v| [(key.clone(), v)].to_object().to_any();
        let missing = own(Any::undefined());
        assert_eq!(
            missing.clone().known_member_present(method),
            Ok(false.into())
        );
        assert_eq!(
            missing
                .known_dot(method)
                .option_call::<[Any; 0]>(|| panic!("skipped"))
                .end(),
            Ok(Any::undefined())
        );
        let value = own(crate::vm::test::function::returns(7.0.into()));
        assert_eq!(value.known_dot(method).end_call(|| Ok([])), Ok(7.0.into()));
        // A present, noncallable property still evaluates arguments first.
        assert_eq!(
            own(1.0.into())
                .known_dot(method)
                .option_call::<[Any; 0]>(|| Err(2.0.into()))
                .end(),
            Err(2.0.into())
        );
        // Closing a skipped region before the call also evaluates its arguments.
        assert_eq!(
            Any::undefined()
                .option_known_dot(method)
                .end_call::<[Any; 0]>(|| Err(3.0.into())),
            Err(3.0.into())
        );
    }

    #[test]
    fn compiled_reduction_preserves_argument_presence_and_error_identity() {
        use crate::vm::member_functions;
        let reduce = || [].to_array().to_any().known_dot(&member_functions::REDUCE);
        let callback = crate::vm::test::function::identity();
        assert_eq!(
            reduce().end_call(|| Ok([callback.clone()])),
            Err(String::from_static(&known_strings::EMPTY_REDUCTION).into())
        );
        assert_eq!(
            reduce().end_call(|| Ok([callback, Any::undefined()])),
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
                .dot(String::from_utf8("a").into())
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
        let s: Any = String::from_utf8("ab").into();
        assert_eq!(
            s.clone().dot(1.0.to_any()).end(),
            Ok(String::from_utf8("b").into())
        );
        assert_eq!(s.dot(2.0.to_any()).end(), Ok(Any::undefined()));
    }

    /// The dispatch wiring itself, as opposed to `Object::member_access`'s
    /// own behavior, which is tested in `vm/object/member_access.rs`.
    #[test]
    fn object_receiver_dispatches_to_object_member_access() {
        let object: Any = [(String::from_utf8("a"), 1.0.to_any())]
            .to_object()
            .to_any();
        assert_eq!(
            object.clone().dot(String::from_utf8("a").into()).end(),
            Ok(1.0.to_any())
        );
        assert_eq!(
            object.dot(String::from_utf8("b").into()).end(),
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
            f.clone().dot(String::from_utf8("length").into()).end(),
            Ok(0.0.to_any())
        );
        assert_eq!(
            f.dot(String::from_utf8("a").into()).end(),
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
            true.to_any().dot(String::from_utf8("length").into()).end(),
            Ok(Any::undefined())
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
                .option_dot(|| Err(String::from_utf8("boom").into()))
                .end(),
            Ok(Any::undefined())
        );
        assert_eq!(
            object
                .clone()
                .option_dot(|| Ok(String::from_utf8("a").into()))
                .end(),
            Ok(1.0.to_any())
        );
        assert_eq!(
            object
                .option_dot(|| Err(String::from_utf8("boom").into()))
                .end(),
            Err(String::from_utf8("boom").into())
        );
    }
}
