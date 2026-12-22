use crate::vm::Ref;
use std::borrow::Cow;

use super::method::{Method, is_name, method, native_method};
use crate::vm::{
    Any, Index, Number, String, Values, ViewAny,
    member_access::{non_nullish_receiver, undefined_if_absent},
};

/// Generated scopes carry an `Index`. Hosts and expressions without a
/// literal table may supply an owned string in an `Any`. Only a method
/// fallback needs the key as a VM value.
pub trait PropertyKey {
    fn own<'a>(&self, receiver: &'a Any) -> Option<ViewAny<'a>>;
    fn value(&self) -> Cow<'_, Any>;
}

impl PropertyKey for Index {
    fn own<'a>(&self, receiver: &'a Any) -> Option<ViewAny<'a>> {
        match receiver.unpack_ref() {
            Ref::Array(a) => a.member_index(*self),
            Ref::String(s) => s.member_index(*self),
            Ref::Object(o) => o.member_index(*self),
            Ref::Function(f) => f.member_index(*self),
            _ => None,
        }
    }

    fn value(&self) -> Cow<'_, Any> {
        Cow::Owned(match *self {
            Index::String(s) => String::from_static(s).into(),
            Index::Number(n) => n.into(),
            Index::Element(i) => Number::from(i).into(),
        })
    }
}

impl PropertyKey for Any {
    fn own<'a>(&self, receiver: &'a Any) -> Option<ViewAny<'a>> {
        self.view().own(receiver)
    }

    fn value(&self) -> Cow<'_, Any> {
        Cow::Borrowed(self)
    }
}

impl PropertyKey for ViewAny<'_> {
    fn own<'a>(&self, receiver: &'a Any) -> Option<ViewAny<'a>> {
        match receiver.unpack_ref() {
            Ref::Array(a) => a.member_access(*self),
            Ref::String(s) => s.member_access(*self),
            Ref::Object(o) => o.member_access(*self),
            Ref::Function(f) => f.member_access(*self),
            _ => None,
        }
    }

    fn value(&self) -> Cow<'_, Any> {
        Cow::Borrowed(self)
    }
}

/// A property step's live state: the receiver and the key, the read
/// deferred to the exit that needs it. `end` reads the property; a call
/// exit resolves the callee — an object's own property or an array's
/// element first, then the body the runtime value's `dot` answers for the
/// name, then the receiver type's native member function for a name
/// without a body — and the guard of `|?.()` asks the same resolution
/// whether there is a callee at all. Holding the key rather than the
/// value is what lets a call reach a built-in the receiver does not own,
/// `[1].at(0)`, and what keeps the receiver for it.
///
/// The receiver is never nullish: [`Member::new`] throws for one, before
/// the arguments of any step, and a live chain is one that got past it.
/// A call resolves the member before arguments, then resolves it again at
/// invocation. Resolution is pure; its failure must precede argument control.
///
/// The receiver is seen where it lives, and a read only looks at it: the
/// caller holds the one a chain opens on, and the chain itself the value a
/// step before this one made (`OptionPropertyLambda`). Native built-ins
/// borrow the receiver and arguments for the duration of the call.
pub(crate) struct Member<'a, K> {
    receiver: ViewAny<'a>,
    key: K,
}

impl<'a, K: PropertyKey> Member<'a, K> {
    /// Native entries admit their own names. Runtime-only methods come
    /// from the shared interpreter inventory, paired with their receiver
    /// type's prototype by the existing methods generator.
    fn admits(&self, key: ViewAny<'_>) -> bool {
        if method(self.receiver, key).is_some() {
            return true;
        }
        let type_name = match self.receiver.unpack_ref() {
            Ref::Array(_) => "Array",
            Ref::String(_) => "String",
            Ref::Number(_) => "Number",
            Ref::Boolean(_) => "Boolean",
            Ref::BigInt(_) => "BigInt",
            Ref::Function(_) => "Function",
            _ => "Object",
        };
        super::methods_table::RUNTIME_ONLY
            .iter()
            .any(|(type_, name)| *type_ == type_name && is_name(key, name))
    }

    /// The `.` node's own step: a nullish receiver throws
    /// (`member_access::non_nullish_receiver`) — real JS's `[]` runs the
    /// same `ToObject` failure ahead of any key handling — and any other
    /// opens the step.
    pub(crate) fn new(receiver: ViewAny<'a>, key: K) -> Self {
        non_nullish_receiver(&receiver);
        Self { receiver, key }
    }

    /// The property the receiver owns under the key, or `None`. An
    /// `Array`, `String`, `Object` or `Function` receiver is dispatched to
    /// its own `member_access` (`vm/array/member_access.rs`,
    /// `vm/string/member_access.rs`, `vm/object/member_access.rs`,
    /// `vm/function/member_access.rs` — a function's one property is its
    /// `length`), the same split `Any::entry` has between its dispatcher
    /// and `Object::own_property`. Every remaining receiver — `Number`,
    /// `Boolean`, `BigInt` — owns nothing. No prototype chain: a built-in
    /// member function is reachable through a call alone, never as a
    /// value, which is the compiler's rule too
    /// (`fjs/js/prototype/README.md`).
    ///
    /// What the read answers, and what a call step finds before the
    /// built-ins: an own property shadows a built-in of the same name as it
    /// does in JavaScript — `{ toString: f }.toString()` calls `f`, and
    /// `[f][0](1)` calls the element — and an own property that is no
    /// function is called and thrown for, never passed over for a built-in:
    /// `"a"[0]()` and `f.length()` are the `TypeError` JavaScript throws,
    /// and `"a"[0]?.()` throws too, since the character is not nullish.
    fn own(&self) -> Option<ViewAny<'_>> {
        self.key.own(&self.receiver)
    }

    /// The property read, `a.b`: the own property, or `undefined`
    /// (`member_access::undefined_if_absent`).
    pub(crate) fn read(self) -> Any {
        undefined_if_absent(self.own())
    }

    /// The function the runtime value's `dot` answers for the receiver and
    /// the key, or `None`: the body of the name, a function of the receiver
    /// answering the function of the arguments, `undefined` for a receiver
    /// the name is no member of, or the throw of its first step
    /// (`fjs/js/runtime`'s `dot`; `fjs/js/runtime/README.md`, "How NaNVM
    /// finds it"). `dot` is pure, so the guard of `?.()` and the call may
    /// each ask it. Asked before the native table, as the interpreter asks
    /// it, so a name with a body is the body's wherever it is called and a
    /// native beside a body is unreachable: substituting a native for a
    /// body, which DESIGN.md §13 allows a VM, is a measured change to this
    /// order, not an entry in the table.
    fn body(&self, runtime: ViewAny<'_>, key: ViewAny<'_>) -> Option<Any> {
        // Runtime overrides do not add names to a receiver's prototype.
        if !self.admits(key) {
            return None;
        }
        let Ref::Object(object) = runtime.unpack_ref() else {
            return None;
        };
        let dot = object.own_property(&String::from_static(&crate::vm::known_strings::DOT))?;
        let dot = dot.try_function()?;
        dot.call_args(crate::vm::Values::new(&[self.receiver, key]))
            .defined()
    }

    /// The guard of `|?.()`: whether the callee the call would find is
    /// nullish — an own property that is, or nothing at all, no own
    /// property and no built-in of the name, native or the runtime's, which
    /// the runtime's body decides for the receiver, and may throw deciding.
    /// `({}).at?.()` skips; `({}).toString?.()` calls.
    pub(crate) fn is_nullish(&self, runtime: ViewAny<'_>) -> bool {
        match self.own() {
            Some(v) => v.is_nullish(),
            None => {
                let key = self.key.value();
                self.body(runtime, key.view()).is_none()
                    && method(self.receiver, key.view()).is_none()
            }
        }
    }

    /// The call, its arguments already evaluated: the own property or
    /// element if there is one — `Any::call` throwing for a value that is
    /// no function — else the function the runtime value's body answers
    /// for the receiver, called with the arguments, else the receiver
    /// type's native built-in of the name with the receiver, for a name
    /// without a body, else the `TypeError` for calling `undefined`, as
    /// JavaScript throws on a type without the method. Fixed arguments and
    /// validated spread arrays both lend their slots through `Values`.
    pub(crate) fn call(&self, runtime: ViewAny<'_>, args: Values<'_>) -> Any {
        self.call_with(|m, key| m.body(runtime, key), method, args)
    }

    /// An explicit native call checks the own property or element first,
    /// then the native implementations, including the array reductions.
    /// Intrinsic helpers such as `slice(s, a, b)` use this entry point.
    pub(crate) fn call_native(&self, args: Values<'_>) -> Any {
        self.call_with(|_, _| None, native_method, args)
    }

    /// The ladder [`Member::call`] documents, the body lookup deferred:
    /// `body` is asked only where the receiver owns nothing under the key,
    /// so an own property is answered before the runtime is, and a runtime
    /// whose `dot` throws never reaches a receiver that shadows the name.
    fn call_with(
        &self,
        body: impl FnOnce(&Self, ViewAny<'_>) -> Option<Any>,
        fallback: impl FnOnce(ViewAny<'_>, ViewAny<'_>) -> Option<Method>,
        args: Values<'_>,
    ) -> Any {
        if let Some(callee) = self.own() {
            return callee.call_args(args);
        }
        let key = self.key.value();
        if let Some(f) = body(self, key.view()) {
            return f.view().call_args(args);
        }
        match fallback(self.receiver, key.view()) {
            Some(f) => f(self.receiver, args),
            None => Any::undefined().view().call_args(args),
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::Function;
    use crate::vm::test::function::{no_args, returns, rt, throws};
    use crate::vm::{
        Any, Nullish, String, ToAny, ToArray, ToObject, error, test::assert_throws, throw,
    };

    /// A function answering `7`, whatever it is called with.
    fn seven() -> Any {
        returns(7.0.to_any())
    }

    /// A lookup provider that returns a captured value without calling it.
    fn answering(value: Any) -> Any {
        [(
            String::from_utf8("dot"),
            Function::static_function(
                |self_, _| self_.frame().item(0).to_any(),
                2,
                [value].to_array(),
                None,
            )
            .to_any(),
        )]
        .to_object()
        .to_any()
    }

    fn throwing() -> Any {
        [(
            String::from_utf8("dot"),
            Function::static_function(
                |_, _| throw(String::from_utf8("lookup").into()),
                2,
                [].to_array(),
                None,
            )
            .to_any(),
        )]
        .to_object()
        .to_any()
    }

    /// The public query performs the complete guard: stored nullish values
    /// shadow native names, and nonnullish values are present before any
    /// callable check. Native methods need not exist as readable properties.
    #[test]
    fn member_presence() {
        let one: Any = [1.0.to_any()].to_array().to_any();
        for runtime in [Any::undefined(), [].to_object().to_any(), rt()] {
            assert_eq!(
                one.clone()
                    .view()
                    .member_present_key(String::from_utf8("at").into(), runtime.view()),
                true.to_any()
            );
            assert_eq!(
                one.clone()
                    .view()
                    .member_present_key(0.0.to_any(), runtime.view()),
                true.to_any()
            );
            assert_eq!(
                one.clone()
                    .view()
                    .member_present_key(String::from_utf8("length").into(), runtime.view()),
                true.to_any()
            );
            assert_eq!(
                one.clone()
                    .view()
                    .member_present_key(String::from_utf8("missing").into(), runtime.view()),
                false.to_any()
            );
        }
        for value in [
            Any::undefined(),
            Nullish::Null.to_any(),
            0.0.to_any(),
            false.to_any(),
            String::from_utf8("").into(),
            seven(),
        ] {
            let expected = !value.is_nullish();
            let object = [(String::from_utf8("toString"), value)]
                .to_object()
                .to_any();
            assert_eq!(
                object
                    .view()
                    .member_present_key(String::from_utf8("toString").into(), throwing().view()),
                expected.to_any()
            );
        }
        assert_eq!(
            seven()
                .view()
                .member_present_key(String::from_utf8("length").into(), throwing().view()),
            true.to_any()
        );
        assert_throws(
            || {
                Any::undefined()
                    .view()
                    .member_present_key(String::from_utf8("a").into(), rt().view())
            },
            error::nullish_to_object(),
        );
        assert_throws(
            || {
                Nullish::Null
                    .to_any()
                    .view()
                    .member_present_key(String::from_utf8("a").into(), rt().view())
            },
            error::nullish_to_object(),
        );
    }

    /// Runtime presence is an undefined-only check, unlike own-property
    /// nullishness. No argument-stage callable is invoked by the query.
    #[test]
    fn runtime_presence_and_admission() {
        let one: Any = [1.0.to_any()].to_array().to_any();
        let failing = throws(String::from_utf8("callee").into());
        for value in [
            Nullish::Null.to_any(),
            0.0.to_any(),
            false.to_any(),
            String::from_utf8("").into(),
            [].to_object().to_any(),
            failing,
        ] {
            let runtime = answering(value);
            assert_eq!(
                one.clone()
                    .view()
                    .member_present_key(String::from_utf8("at").into(), runtime.view()),
                true.to_any()
            );
        }
        let noncallable = [(String::from_utf8("dot"), Nullish::Null.to_any())]
            .to_object()
            .to_any();
        assert_eq!(
            one.clone()
                .view()
                .member_present_key(String::from_utf8("at").into(), noncallable.view()),
            true.to_any()
        );
        assert_eq!(
            one.clone().view().member_present_key(
                String::from_utf8("at").into(),
                answering(Any::undefined()).view()
            ),
            true.to_any()
        );
        assert_throws(
            || {
                one.clone()
                    .view()
                    .member_present_key(String::from_utf8("at").into(), throwing().view())
            },
            String::from_utf8("lookup").into(),
        );
        // The provider cannot invent an unadmitted name or add a native
        // method to a type whose prototype has no such member.
        assert_eq!(
            one.view()
                .member_present_key(String::from_utf8("unknown").into(), throwing().view()),
            false.to_any()
        );
        let object = [].to_object().to_any();
        assert_eq!(
            object
                .view()
                .member_present_key(String::from_utf8("at").into(), answering(seven()).view()),
            false.to_any()
        );
        for (type_, name) in super::super::methods_table::RUNTIME_ONLY {
            let receiver: Any = match *type_ {
                "String" => String::from_utf8("abc").into(),
                "Array" => [1.0.to_any()].to_array().to_any(),
                _ => panic!("no runtime-only test receiver for {type_}"),
            };
            assert_eq!(
                receiver
                    .clone()
                    .view()
                    .member_present_key(String::from_static(name).into(), Any::undefined().view()),
                false.to_any()
            );
            assert_eq!(
                receiver
                    .clone()
                    .view()
                    .member_present_key(String::from_static(name).into(), rt().view()),
                true.to_any()
            );
            assert_eq!(
                receiver.clone().view().member_present_key(
                    String::from_static(name).into(),
                    answering(Nullish::Null.to_any()).view()
                ),
                true.to_any()
            );
            assert_throws(
                || {
                    receiver
                        .clone()
                        .view()
                        .member_present_key(String::from_static(name).into(), throwing().view())
                },
                String::from_utf8("lookup").into(),
            );
            assert_eq!(
                receiver
                    .clone()
                    .view()
                    .dot_key(String::from_static(name).into())
                    .option_call(Any::undefined().view(), || panic!(
                        "missing runtime skips arguments"
                    ))
                    .end(),
                Any::undefined()
            );
            assert_eq!(
                receiver
                    .view()
                    .dot_key(String::from_static(name).into())
                    .end_call(answering(seven()).view(), no_args),
                7.0.to_any()
            );
            assert_eq!(
                1.0.to_any()
                    .view()
                    .member_present_key(String::from_static(name).into(), throwing().view()),
                false.to_any()
            );
        }
    }

    /// The host thunk API schedules member resolution before arguments.
    /// A panic sentinel pins whether that thunk is forced; it does not
    /// choose between two FunctionalScript failure diagnostics.
    #[test]
    fn ordinary_lookup_precedes_arguments() {
        let one: Any = [1.0.to_any()].to_array().to_any();
        assert_throws(
            || {
                one.clone()
                    .view()
                    .dot_key(String::from_utf8("at").into())
                    .end_call(throwing().view(), || panic!("lookup must fail first"))
            },
            String::from_utf8("lookup").into(),
        );
        assert_throws(
            || {
                one.clone()
                    .view()
                    .option_dot_key(|| String::from_utf8("at").into())
                    .call(throwing().view(), || panic!("lookup must fail first"))
                    .end()
            },
            String::from_utf8("lookup").into(),
        );
        assert_throws(
            || {
                one.view()
                    .option_dot_key(|| String::from_utf8("at").into())
                    .end_call(throwing().view(), || panic!("lookup must fail first"))
            },
            String::from_utf8("lookup").into(),
        );
    }

    /// An own property shadows the built-in of the same name, and an own
    /// property that is no function is the `TypeError` for calling it,
    /// never the built-in behind it.
    #[test]
    fn own_property_first() {
        let shadowed: Any = [(String::from_utf8("toString"), seven())]
            .to_object()
            .to_any();
        assert_eq!(
            shadowed
                .clone()
                .view()
                .dot_key(String::from_utf8("toString").into())
                .end_call(rt().view(), no_args),
            7.0.to_any()
        );
        // The own function is answered before the runtime is asked, so a
        // `dot` that throws is never reached.
        assert_eq!(
            shadowed
                .view()
                .dot_key(String::from_utf8("toString").into())
                .end_call(throwing().view(), no_args),
            7.0.to_any()
        );
        let not_callable: Any = [(String::from_utf8("toString"), 1.0.to_any())]
            .to_object()
            .to_any();
        assert_throws(
            || {
                not_callable
                    .view()
                    .dot_key(String::from_utf8("toString").into())
                    .end_call(rt().view(), no_args)
            },
            error::unexpected_type(),
        );
    }

    /// The runtime value's `dot` is asked before the native table: a body
    /// for a name the table answers too is what the call reaches, and the
    /// table answers only where `dot` says `undefined` — `at`, which has
    /// no body in the runtime, is the native's through it.
    #[test]
    fn body_before_native() {
        let answering: Any = [(
            String::from_utf8("dot"),
            Function::static_function(
                |self_, _| self_.frame().item(0).to_any(),
                2,
                [seven()].to_array(),
                None,
            )
            .to_any(),
        )]
        .to_object()
        .to_any();
        let one: Any = [1.0.to_any()].to_array().to_any();
        let zero = || [0.0.to_any()].to_array().to_any();
        assert_eq!(
            one.clone()
                .view()
                .dot_key(String::from_utf8("at").into())
                .end_call(answering.view(), zero),
            7.0.to_any()
        );
        assert_eq!(
            one.view()
                .dot_key(String::from_utf8("at").into())
                .end_call(rt().view(), zero),
            1.0.to_any()
        );
    }

    /// The guard of `?.()` asks `dot` before the native table too, and
    /// before any argument: for `[1].at?.(x)` on a runtime whose `dot`
    /// throws, the answer is that throw and `x` is never evaluated, where
    /// the native table alone would call `at` with `x`. The call asks in
    /// the same order.
    #[test]
    fn guard_asks_body_first() {
        let throwing: Any = [(
            String::from_utf8("dot"),
            Function::static_function(
                |_, _| throw(String::from_utf8("boom").into()),
                2,
                [].to_array(),
                None,
            )
            .to_any(),
        )]
        .to_object()
        .to_any();
        let one: Any = [1.0.to_any()].to_array().to_any();
        assert_throws(
            || {
                one.clone()
                    .view()
                    .dot_key(String::from_utf8("at").into())
                    .option_call(throwing.view(), || panic!("the argument is not evaluated"))
                    .end()
            },
            String::from_utf8("boom").into(),
        );
        let zero = || [0.0.to_any()].to_array().to_any();
        assert_eq!(
            one.clone()
                .view()
                .dot_key(String::from_utf8("at").into())
                .option_call(rt().view(), zero)
                .end(),
            1.0.to_any()
        );
        assert_throws(
            || {
                one.view()
                    .dot_key(String::from_utf8("at").into())
                    .end_call(throwing.view(), zero)
            },
            String::from_utf8("boom").into(),
        );
    }

    /// `[f][0](...)` calls the element; `[1][0](...)` throws for it.
    #[test]
    fn array_element_first() {
        let fs: Any = [seven()].to_array().to_any();
        assert_eq!(
            fs.view()
                .dot_key(0.0.to_any())
                .end_call(rt().view(), no_args),
            7.0.to_any()
        );
        let ns: Any = [1.0.to_any()].to_array().to_any();
        assert_throws(
            || {
                ns.view()
                    .dot_key(0.0.to_any())
                    .end_call(rt().view(), no_args)
            },
            error::unexpected_type(),
        );
    }

    /// A name with no own property and no built-in is the `TypeError` for
    /// calling `undefined`; an own property that is no function — a
    /// string's character, a function's `length` — is the `TypeError` for
    /// calling it. JavaScript throws for all four.
    #[test]
    fn no_method_throws() {
        let object: Any = [].to_object().to_any();
        assert_throws(
            || {
                object
                    .view()
                    .dot_key(String::from_utf8("at").into())
                    .end_call(rt().view(), no_args)
            },
            error::unexpected_type(),
        );
        let s: Any = String::from_utf8("ab").into();
        assert_throws(
            || {
                s.view()
                    .dot_key(0.0.to_any())
                    .end_call(rt().view(), no_args)
            },
            error::unexpected_type(),
        );
        assert_throws(
            || {
                seven()
                    .view()
                    .dot_key(String::from_utf8("length").into())
                    .end_call(rt().view(), no_args)
            },
            error::unexpected_type(),
        );
        assert_throws(
            || {
                1.0.to_any()
                    .view()
                    .dot_key(String::from_utf8("at").into())
                    .end_call(rt().view(), no_args)
            },
            error::unexpected_type(),
        );
    }

    /// The guard of `?.()` asks the same resolution: nothing to call skips,
    /// a built-in does not, an own nullish property skips, and an own
    /// property that is not nullish is called — and thrown for where it is
    /// no function, as JavaScript does for `"a"[0]?.()` and `f.length?.()`.
    #[test]
    fn option_call_guard_sees_built_ins() {
        let object: Any = [(String::from_utf8("u"), Nullish::Null.to_any())]
            .to_object()
            .to_any();
        assert_eq!(
            object
                .clone()
                .view()
                .dot_key(String::from_utf8("at").into())
                .option_call(rt().view(), no_args)
                .end(),
            Any::undefined()
        );
        let s: Any = String::from_utf8("a").into();
        assert_throws(
            || {
                s.view()
                    .dot_key(0.0.to_any())
                    .option_call(rt().view(), no_args)
                    .end()
            },
            error::unexpected_type(),
        );
        assert_throws(
            || {
                seven()
                    .view()
                    .dot_key(String::from_utf8("length").into())
                    .option_call(rt().view(), no_args)
                    .end()
            },
            error::unexpected_type(),
        );
        assert_eq!(
            object
                .clone()
                .view()
                .dot_key(String::from_utf8("u").into())
                .option_call(rt().view(), no_args)
                .end(),
            Any::undefined()
        );
        assert_eq!(
            object
                .view()
                .dot_key(String::from_utf8("toString").into())
                .option_call(rt().view(), no_args)
                .end(),
            String::from_utf8("[object Object]").into()
        );
    }

    /// The arguments of a built-in are the array a call spreads: a value
    /// that is no array throws before the built-in runs, as `Any::call`
    /// throws for it.
    #[test]
    fn built_in_arguments_must_be_an_array() {
        assert_throws(
            || {
                1.0.to_any()
                    .view()
                    .dot_key(String::from_utf8("toString").into())
                    .end_call(rt().view(), || Nullish::Null.to_any())
            },
            error::unexpected_type(),
        );
    }

    /// The read is deferred to the exit, unobservably: `end` still answers
    /// the property, a nullish receiver still throws at `dot`, before any
    /// arguments.
    #[test]
    fn deferred_read() {
        let object: Any = [(String::from_utf8("a"), 1.0.to_any())]
            .to_object()
            .to_any();
        assert_eq!(
            object.view().dot_key(String::from_utf8("a").into()).end(),
            1.0.to_any()
        );
        assert_throws(
            || {
                Any::undefined()
                    .view()
                    .dot_key(String::from_utf8("toString").into())
                    .end_call(rt().view(), || throw(String::from_utf8("boom").into()))
            },
            error::nullish_to_object(),
        );
    }
}
