//! The runtime, `fjs/js/runtime`, as a value: `npm run gen` compiles the
//! module into `tests/test/gen.runtime.rs`, through the runtime
//! printer (`fjs/compiler/rust/runtime`) and the ordinary backend, as any
//! module is compiled. [`runtime`] answers the `runtime` export object —
//! four functions: `static` and `dot` over the module's tables, `in`,
//! the body of the `in` operator, and `Boolean`, the shared `!!value` body. A
//! compiled module builds its own, pruned to what it uses; this one is the
//! whole runtime, which this crate's tests read.
//! Generated Rust links each referenced static when it initializes the module.
//! For example, it binds `builtin_object_is` once and captures that value
//! in functions that use `Object.is`. A member call asks `dot` for
//! the function its body answers for
//! the receiver, after the receiver's own property and before the native
//! table ([`Member::call`](crate::vm::lambda::Member)). An `in` node uses
//! [`Any::in_`]. The corpus compares it with the runtime's `in` function
//! for each key and receiver. A `Boolean` node calls its `Boolean`
//! body with the operand, using the existing logical-not operations rather
//! than a separate native conversion. Every static body
//! is a closure carrying the NativeFunction text of its id, and
//! `Object.entries` is the built-in itself, so the table is complete; the
//! identity is the value's, two reads of a static one closure. No VM holds a runtime, and
//! the library asks nothing of it but through the value it is given. The
//! design: `fjs/js/runtime/README.md`, "How NaNVM finds it".

/// The whole runtime, compiled for this crate's tests only: the library
/// ships none. Included from `tests/`, outside what the library ships,
/// under the VM the tests run on.
#[cfg(test)]
pub(super) mod compiled {

    include!("../../tests/test/gen.runtime.rs");
}

use crate::vm::{Any, Object, error};

/// A compiled module builds its own runtime and returns its export object.
/// A failed initialization throws the original VM value.
pub type Module = fn() -> Any;

/// Read the exports of a compiled module. A malformed module returning a
/// non-object throws a TypeError.
pub fn exports(module: Module) -> Object {
    Object::try_from(module()).unwrap_or_else(|_| crate::vm::throw(error::not_an_export_object()))
}

#[cfg(test)]
mod tests {
    use super::compiled::runtime;
    use crate::vm::test::function::{returns, throws};
    use crate::vm::{
        Any, BigInt, Nullish, String, ToAny, ToArray, ToObject, error, unstable::static_read,
    };

    /// A module answering a fixed object, its throw, or a value that is no
    /// export object.
    fn object() -> Any {
        [(String::from_utf8("a"), 1.0.to_any())]
            .to_object()
            .to_any()
    }
    fn throwing() -> Any {
        crate::vm::throw(String::from_utf8("boom").into())
    }
    fn number() -> Any {
        42.0.to_any()
    }

    /// The export object is the module's answer; a throw is its value, and
    /// a value that is no object is refused with one `TypeError`.
    #[test]
    fn exports() {
        use crate::vm::exports;
        let object = exports(object);
        assert_eq!(
            object
                .own_property(&String::from_utf8("a"))
                .map(crate::vm::ViewAny::to_any),
            Some(1.0.to_any())
        );
        crate::vm::test::assert_throws(|| exports(throwing), String::from_utf8("boom").into());
        crate::vm::test::assert_throws(|| exports(number), error::not_an_export_object());
    }

    /// A property of the runtime value, by its key.
    fn at(value: &Any, key: &str) -> Any {
        value.view().dot_key(String::from_utf8(key).into()).end()
    }

    /// The function the runtime's `static` answers for an id.
    fn static_at(rt: &Any, id: &str) -> Any {
        at(rt, "static")
            .view()
            .call([String::from_utf8(id).into()].to_array().to_any())
    }

    /// The generated Boolean body uses logical not twice. Containers and
    /// functions are truthy without calling their primitive-conversion hooks.
    #[test]
    fn boolean_body() {
        let rt: Any = runtime();
        let boolean = at(&rt, "Boolean");
        let boom = throws(String::from_utf8("must not convert").into());
        let hooked: Any = [
            (String::from_utf8("valueOf"), boom.clone()),
            (String::from_utf8("toString"), boom.clone()),
        ]
        .to_object()
        .to_any();
        let cases = [
            (Any::undefined(), false),
            (Nullish::Null.to_any(), false),
            (false.to_any(), false),
            (true.to_any(), true),
            (0.0.to_any(), false),
            ((-0.0).to_any(), false),
            (f64::NAN.to_any(), false),
            (1.0.to_any(), true),
            ((-1.0).to_any(), true),
            (f64::INFINITY.to_any(), true),
            (f64::NEG_INFINITY.to_any(), true),
            (String::from_utf8("").into(), false),
            (String::from_utf8("false").into(), true),
            (BigInt::from(0i64).to_any(), false),
            (BigInt::from(1i64).to_any(), true),
            (BigInt::from(-1i64).to_any(), true),
            ([].to_array().to_any(), true),
            ([].to_object().to_any(), true),
            (hooked, true),
            (boom, true),
        ];
        for (value, expected) in cases {
            assert_eq!(
                boolean.clone().view().call([value].to_array().to_any()),
                expected.to_any()
            );
        }
        assert_eq!(boolean.view().call([].to_array().to_any()), false.to_any());
    }

    /// The runtime as a value: its lookup functions over the shared tables.
    /// `static` answers a body as a function — `Object.is`, SameValue,
    /// with the NativeFunction text of its id and the `length` of its body
    /// — one value however often it is asked, as the language's own
    /// identity has it; `Object.entries` is the built-in itself, with its
    /// text; an id without a body is `undefined`; and `dot` is the
    /// dispatcher, answering an own property, a member's function of the
    /// arguments — a body keeps its own text, since no program reads a
    /// member as a value — or `undefined`.
    #[test]
    fn value() {
        let rt: Any = runtime();
        let is = static_at(&rt, "Object.is");
        assert_eq!(
            is.clone().to_string(),
            String::from_utf8("function is() { [native code] }")
        );
        assert_eq!(
            is.view().dot_key(String::from_utf8("length").into()).end(),
            2.0.to_any()
        );
        let call = |a: Any, b: Any| is.clone().view().call([a, b].to_array().to_any());
        assert_eq!(call((-0.0).to_any(), 0.0.to_any()), false.to_any());
        assert_eq!(call(f64::NAN.to_any(), f64::NAN.to_any()), true.to_any());
        assert_eq!(
            call(String::from_utf8("a").into(), String::from_utf8("a").into()),
            true.to_any()
        );
        let again = static_at(&rt, "Object.is");
        assert_eq!(is, again);
        assert!(is.same_value(&again));
        let is_nan = static_at(&rt, "Number.isNaN");
        assert_eq!(
            is_nan.clone().to_string(),
            String::from_utf8("function isNaN() { [native code] }")
        );
        assert_ne!(is, is_nan);
        let entries = static_at(&rt, "Object.entries");
        assert_eq!(
            entries.clone().to_string(),
            String::from_utf8("function entries() { [native code] }")
        );
        assert_eq!(
            entries
                .view()
                .dot_key(String::from_utf8("length").into())
                .end(),
            1.0.to_any()
        );
        let pairs = entries
            .clone()
            .view()
            .call([String::from_utf8("ab").into()].to_array().to_any());
        assert_eq!(pairs.to_json(), Ok(r#"[["0","a"],["1","b"]]"#.into()));
        crate::vm::test::assert_throws(
            || entries.view().call([].to_array().to_any()),
            error::nullish_to_object(),
        );
        for id in ["Object.assign", "Math.cbrt", "Object", "is", "toString", ""] {
            assert!(static_at(&rt, id).is_nullish(), "{id}");
        }
        let dot = at(&rt, "dot");
        let dispatch = |receiver: Any, key: &str| {
            dot.clone().view().call(
                [receiver, String::from_utf8(key).into()]
                    .to_array()
                    .to_any(),
            )
        };
        assert!(dispatch(1.0.to_any(), "startsWith").is_nullish());
        assert!(dispatch(String::from_utf8("abc").into(), "slice").is_nullish());
        let f = returns(7.0.to_any());
        let own: Any = [(String::from_utf8("startsWith"), f.clone())]
            .to_object()
            .to_any();
        assert_eq!(dispatch(own, "startsWith"), f);
        let on_abc = dispatch(String::from_utf8("abc").into(), "startsWith");
        assert_ne!(
            on_abc.clone().to_string(),
            String::from_utf8("function startsWith() { [native code] }")
        );
        assert_eq!(
            on_abc.view().call(
                [String::from_utf8("bc").into(), 1.0.to_any()]
                    .to_array()
                    .to_any()
            ),
            true.to_any()
        );
    }

    /// A compiled read of a static: `static_read` asks the runtime's
    /// `static` for the id, the one closure however often it is read, and
    /// refuses an id the runtime answers no function for rather than
    /// answer `undefined` — the one refusal whatever the id names.
    #[test]
    fn static_read_by_path() {
        let rt: Any = runtime();
        let is = static_read(rt.view(), "Object.is");
        assert_eq!(is, static_at(&rt, "Object.is"));
        assert_eq!(static_read(rt.view(), "Object.is"), is);
        assert_eq!(
            static_read(rt.view(), "Object.entries"),
            static_at(&rt, "Object.entries")
        );
        assert_eq!(
            static_read(rt.view(), "Object.keys"),
            static_at(&rt, "Object.keys")
        );
        for path in ["Object.assign", "Math.cbrt", "Object", "Math"] {
            crate::vm::test::assert_throws(
                || static_read(rt.view(), path),
                error::no_static_function(path),
            );
        }
    }

    #[test]
    fn struct_eq_resumes_siblings() {
        let nested = |field: bool, element: bool| -> Any {
            let record = [
                (String::from_utf8("a"), true.to_any()),
                (String::from_utf8("b"), field.to_any()),
            ]
            .to_object();
            [record.to_any(), element.to_any()].to_array().to_any()
        };
        let compare = at(&runtime(), "structEq");
        let left = nested(true, true);
        for (field, element) in [(true, true), (false, true), (true, false)] {
            let args = [left.clone(), nested(field, element)].to_array().to_any();
            assert_eq!(
                compare.clone().view().call(args),
                (field && element).to_any()
            );
        }
    }

    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn struct_eq_at_depth() {
        fn nested(leaf: f64) -> Vec<Any> {
            let mut levels = [leaf.to_any()].to_vec();
            for _ in 0..10_000 {
                let array = [levels.last().unwrap().clone()].to_array().to_any();
                levels.push([(String::from_utf8("next"), array)].to_object().to_any());
            }
            levels
        }
        let compare = at(&runtime(), "structEq");
        let mut left = nested(0.0);
        for leaf in [0.0, -0.0] {
            let mut right = nested(leaf);
            assert_eq!(
                compare.clone().view().call(
                    [left.last().unwrap().clone(), right.last().unwrap().clone()]
                        .to_array()
                        .to_any()
                ),
                leaf.is_sign_positive().to_any()
            );
            // Release outer levels first to keep fixture teardown shallow too.
            while right.pop().is_some() {}
        }
        while left.pop().is_some() {}
    }

    /// The generated FJS body rounds to binary32 precision, then answers
    /// an ordinary Number. It retains the static's metadata and has no
    /// native fallback when the common runtime omits its binding.
    #[test]
    fn fround_uses_the_common_runtime() {
        let rt: Any = runtime();
        let fround = static_read(rt.view(), "Math.fround");
        assert_eq!(fround, static_at(&rt, "Math.fround"));
        assert_eq!(fround, static_read(rt.view(), "Math.fround"));
        assert_eq!(
            fround.clone().to_string(),
            String::from_utf8("function fround() { [native code] }")
        );
        assert_eq!(at(&fround, "length"), 1.0.to_any());
        for (input, expected) in [
            (0.0, 0.0),
            (-0.0, -0.0),
            (f64::NAN, f64::NAN),
            (f64::INFINITY, f64::INFINITY),
            (f64::NEG_INFINITY, f64::NEG_INFINITY),
            (1.337, 1.337_000_012_397_766_1),
            (1.0 + 2.0_f64.powi(-24), 1.0),
            (1.0 + 3.0 * 2.0_f64.powi(-24), 1.0 + 2.0_f64.powi(-22)),
            (2.0_f64.powi(-150), 0.0),
            (-2.0_f64.powi(-150), -0.0),
            (3.0 * 2.0_f64.powi(-150), 2.0_f64.powi(-148)),
            (2.0_f64.powi(-126) - 2.0_f64.powi(-150), 2.0_f64.powi(-126)),
            (2.0_f64.powi(128) - 2.0_f64.powi(103), f64::INFINITY),
            (f64::MAX, f64::INFINITY),
            (-f64::MAX, f64::NEG_INFINITY),
            (f64::from_bits(1), 0.0),
        ] {
            let result = fround
                .clone()
                .view()
                .call([input.to_any()].to_array().to_any());
            assert!(result.same_value(&expected.to_any()), "input {input}");
        }
        for (input, expected) in [
            (String::from_utf8("1.337").into(), 1.337_000_012_397_766_1),
            (String::from_utf8("-0").into(), -0.0),
            (true.to_any(), 1.0),
            (Nullish::Null.to_any(), 0.0),
            (Any::undefined(), f64::NAN),
        ] {
            let result = fround.clone().view().call([input].to_array().to_any());
            assert!(result.same_value(&expected.to_any()));
        }
        assert!(
            fround
                .clone()
                .view()
                .call([].to_array().to_any())
                .same_value(&f64::NAN.to_any())
        );
        let extra = [(
            String::from_utf8("valueOf"),
            throws(String::from_utf8("must not convert").into()),
        )]
        .to_object()
        .to_any();
        assert_eq!(
            fround
                .clone()
                .view()
                .call([1.0.to_any(), extra].to_array().to_any()),
            1.0.to_any()
        );
        crate::vm::test::assert_throws(
            || {
                fround
                    .view()
                    .call([BigInt::from(1i64).to_any()].to_array().to_any())
            },
            error::mixed_numeric_operands(),
        );
        let missing: Any = [(String::from_utf8("static"), returns(Any::undefined()))]
            .to_object()
            .to_any();
        crate::vm::test::assert_throws(
            || static_read(missing.view(), "Math.fround"),
            error::no_static_function("Math.fround"),
        );
    }

    /// `Object.keys` is the shared runtime's function over native entries,
    /// with stable identity, standard function metadata and a fresh result.
    /// A runtime without its binding cannot supply a native fallback.
    #[test]
    fn object_keys_uses_the_common_runtime() {
        let rt: Any = runtime();
        let keys = static_read(rt.view(), "Object.keys");
        assert_eq!(keys, static_read(rt.view(), "Object.keys"));
        assert_eq!(
            keys.clone().to_string(),
            String::from_utf8("function keys() { [native code] }")
        );
        assert_eq!(
            keys.view()
                .dot_key(String::from_utf8("length").into())
                .end(),
            1.0.to_any()
        );
        let input = [
            (String::from_utf8("b"), 1.0.to_any()),
            (String::from_utf8("10"), 2.0.to_any()),
            (String::from_utf8("2"), 3.0.to_any()),
            (String::from_utf8("u"), Any::undefined()),
            (String::from_utf8("__proto__"), 4.0.to_any()),
        ]
        .to_object()
        .to_any();
        let result = keys.clone().view().call([input].to_array().to_any());
        assert_eq!(
            result.to_json(),
            Ok(r#"["2","10","b","u","__proto__"]"#.into())
        );
        let first = keys
            .clone()
            .view()
            .call([String::from_utf8("").into()].to_array().to_any());
        let second = keys
            .view()
            .call([String::from_utf8("").into()].to_array().to_any());
        assert_ne!(first, second);
        crate::vm::test::assert_throws(
            || static_read(Any::undefined().view(), "Object.keys"),
            error::nullish_to_object(),
        );
        let missing: Any = [(String::from_utf8("static"), returns(Any::undefined()))]
            .to_object()
            .to_any();
        crate::vm::test::assert_throws(
            || static_read(missing.view(), "Object.keys"),
            error::no_static_function("Object.keys"),
        );
    }

    /// `Object.values` projects the shared entries in order into a fresh
    /// array, retaining undefined entries and the identity of copied values.
    /// Nullish inputs throw, and a missing runtime binding has no native fallback.
    #[test]
    fn object_values_uses_the_common_runtime() {
        let rt: Any = runtime();
        let values = static_read(rt.view(), "Object.values");
        assert_eq!(values, static_at(&rt, "Object.values"));
        assert_eq!(values, static_read(rt.view(), "Object.values"));
        assert_eq!(
            values.clone().to_string(),
            String::from_utf8("function values() { [native code] }")
        );
        assert_eq!(
            values
                .view()
                .dot_key(String::from_utf8("length").into())
                .end(),
            1.0.to_any()
        );
        let child: Any = [(String::from_utf8("held"), 7.0.to_any())]
            .to_object()
            .to_any();
        let nested = [child.clone()].to_array().to_any();
        let function = throws(String::from_utf8("must not call").into());
        let input = [
            (String::from_utf8("b"), child.clone()),
            (String::from_utf8("10"), Any::undefined()),
            (String::from_utf8("2"), 2.0.to_any()),
            (String::from_utf8("__proto__"), nested.clone()),
            (String::from_utf8("last"), function.clone()),
        ]
        .to_object()
        .to_any();
        let result = values
            .clone()
            .view()
            .call([input.clone()].to_array().to_any());
        assert_eq!(at(&result, "length"), 5.0.to_any());
        assert_eq!(at(&result, "0"), 2.0.to_any());
        assert_eq!(at(&result, "1"), Any::undefined());
        assert_eq!(at(&result, "2"), child);
        assert_eq!(at(&result, "3"), nested);
        assert_eq!(at(&result, "4"), function);
        assert_ne!(
            result,
            values.clone().view().call([input].to_array().to_any())
        );
        let first = values
            .clone()
            .view()
            .call([String::from_utf8("").into()].to_array().to_any());
        let second = values
            .clone()
            .view()
            .call([String::from_utf8("").into()].to_array().to_any());
        assert_ne!(first, second);
        for input in [Nullish::Null.to_any(), Any::undefined()] {
            crate::vm::test::assert_throws(
                || values.clone().view().call([input].to_array().to_any()),
                error::nullish_to_object(),
            );
        }
        crate::vm::test::assert_throws(
            || values.view().call([].to_array().to_any()),
            error::nullish_to_object(),
        );
        crate::vm::test::assert_throws(
            || static_read(Any::undefined().view(), "Object.values"),
            error::nullish_to_object(),
        );
        let missing: Any = [(String::from_utf8("static"), returns(Any::undefined()))]
            .to_object()
            .to_any();
        crate::vm::test::assert_throws(
            || static_read(missing.view(), "Object.values"),
            error::no_static_function("Object.values"),
        );
    }

    /// A call step reaches a body through the value: `"abc".startsWith`
    /// through `dot`, before the native table, the receiver alone first and
    /// then the arguments, and `?.()` sees the body's function as a callee
    /// on a string and nothing on a number. The search is converted before
    /// the position, as the body orders them: its own `toString`'s throw
    /// wins over the bigint position's `TypeError`.
    #[test]
    fn member_call_through_the_value() {
        let rt: Any = runtime();
        let key: Any = String::from_utf8("startsWith").into();
        assert_eq!(
            1.0.to_any()
                .view()
                .dot_key(key.clone())
                .option_call(rt.view(), || panic!("the arguments of a skipped call"))
                .end(),
            Any::undefined()
        );
        let abc: Any = String::from_utf8("abc").into();
        let args = || [String::from_utf8("ab").into()].to_array().to_any();
        assert_eq!(
            abc.clone()
                .view()
                .dot_key(key.clone())
                .end_call(rt.view(), args),
            true.to_any()
        );
        assert_eq!(
            abc.clone()
                .view()
                .dot_key(key.clone())
                .option_call(rt.view(), args)
                .end(),
            true.to_any()
        );
        assert_eq!(
            abc.clone()
                .view()
                .dot_key(key.clone())
                .end_call(rt.view(), || [String::from_utf8("bc").into(), 1.0.to_any()]
                    .to_array()
                    .to_any()),
            true.to_any()
        );
        crate::vm::test::assert_throws(
            || {
                abc.clone()
                    .view()
                    .dot_key(key.clone())
                    .end_call(rt.view(), || {
                        [String::from_utf8("a").into(), BigInt::from(0i64).to_any()]
                            .to_array()
                            .to_any()
                    })
            },
            error::mixed_numeric_operands(),
        );
        let boom = throws(String::from_utf8("A").into());
        let search: Any = [(String::from_utf8("toString"), boom)].to_object().to_any();
        crate::vm::test::assert_throws(
            || {
                abc.view().dot_key(key).end_call(rt.view(), || {
                    [search, BigInt::from(0i64).to_any()].to_array().to_any()
                })
            },
            String::from_utf8("A").into(),
        );
    }
}
