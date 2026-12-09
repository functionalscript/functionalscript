//! The runtime, `fjs/js/runtime`, as a value: `npm run gen` compiles the
//! module into `tests/test/gen.runtime.rs`, through the runtime
//! printer (`fjs/compiler/rust/runtime`) and the ordinary backend, as any
//! module is compiled. [`runtime`] answers the `runtime` export object —
//! four functions: `static` and `dot` over the module's tables, `in`,
//! the body of the `in` operator, and `Boolean`, the shared `!!value` body. A
//! compiled module builds its own, pruned to what it uses; this one is the
//! whole runtime, which this crate's tests read.
//! A compiled module reads a static function from its runtime value,
//! `static_read(&runtime, "Object.is")?`, which calls `static` with the id
//! ([`unstable::static_read`](crate::vm::unstable::static_read)), a
//! call step asks its `dot` for the function a member's body answers for
//! the receiver, after the receiver's own property and before the native
//! table ([`Member::call`](crate::vm::lambda::Member)), and an `in` node
//! calls its `in` with the key and the value, the naive spelling a
//! native answer may one day substitute
//! (`todo/in-native-substitution.md`). A `Boolean` node calls its `Boolean`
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

/// A compiled module returns its export object or the value its initialization
/// threw. For the production VM, `Module` is `fn() -> Result<Any, Any>`.
/// A module that reads a built-in builds its own runtime value.
pub type Module = fn() -> Result<Any, Any>;

/// `module` evaluated: its export object, or what it threw. A value that is not an object is refused with a
/// `TypeError`, since no compiled module answers one; every consumer that
/// runs a module reads its exports through this, so the refusal is said
/// once.
pub fn exports(module: Module) -> Result<Object, Any> {
    Object::try_from(module()?).map_err(|_| error::not_an_export_object())
}

#[cfg(test)]
mod tests {
    use super::compiled::runtime;
    use crate::vm::test::function::{returns, throws};
    use crate::vm::{Any, BigInt, Nullish, ToAny, ToArray, ToObject, error, unstable::static_read};

    /// A module answering a fixed object, its throw, or a value that is no
    /// export object.
    fn object() -> Result<Any, Any> {
        Ok([(crate::vm::String::from_utf8("a"), 1.0.to_any())]
            .to_object()
            .to_any())
    }
    fn throwing() -> Result<Any, Any> {
        Err(crate::vm::String::from_utf8("boom").into())
    }
    fn number() -> Result<Any, Any> {
        Ok(42.0.to_any())
    }

    /// The export object is the module's answer; a throw is its value, and
    /// a value that is no object is refused with one `TypeError`.
    #[test]
    fn exports() {
        use crate::vm::exports;
        let object = exports(object).unwrap();
        assert_eq!(
            object.own_property(&crate::vm::String::from_utf8("a")),
            Some(1.0.to_any())
        );
        assert_eq!(
            exports(throwing).unwrap_err(),
            crate::vm::String::from_utf8("boom").into()
        );
        assert_eq!(exports(number).unwrap_err(), error::not_an_export_object());
    }

    /// A property of the runtime value, by its key.
    fn at(value: &Any, key: &str) -> Any {
        Any::dot(value.clone(), crate::vm::String::from_utf8(key).into())
            .end()
            .unwrap()
    }

    /// The function the runtime's `static` answers for an id.
    fn static_at(rt: &Any, id: &str) -> Any {
        at(rt, "static")
            .call(
                [crate::vm::String::from_utf8(id).into()]
                    .to_array()
                    .to_any(),
            )
            .unwrap()
    }

    /// The generated Boolean body uses logical not twice. Containers and
    /// functions are truthy without calling their primitive-conversion hooks.
    #[test]
    fn boolean_body() {
        let rt: Any = runtime().unwrap();
        let boolean = at(&rt, "Boolean");
        let boom = throws(crate::vm::String::from_utf8("must not convert").into());
        let hooked: Any = [
            (crate::vm::String::from_utf8("valueOf"), boom.clone()),
            (crate::vm::String::from_utf8("toString"), boom.clone()),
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
            (crate::vm::String::from_utf8("").into(), false),
            (crate::vm::String::from_utf8("false").into(), true),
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
                boolean.clone().call([value].to_array().to_any()),
                Ok(expected.to_any())
            );
        }
        assert_eq!(boolean.call([].to_array().to_any()), Ok(false.to_any()));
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
        let rt: Any = runtime().unwrap();
        let is = static_at(&rt, "Object.is");
        assert_eq!(
            is.clone().to_string(),
            Ok(crate::vm::String::from_utf8(
                "function is() { [native code] }"
            ))
        );
        assert_eq!(
            Any::dot(is.clone(), crate::vm::String::from_utf8("length").into()).end(),
            Ok(2.0.to_any())
        );
        let call = |a: Any, b: Any| is.clone().call([a, b].to_array().to_any());
        assert_eq!(call((-0.0).to_any(), 0.0.to_any()), Ok(false.to_any()));
        assert_eq!(
            call(f64::NAN.to_any(), f64::NAN.to_any()),
            Ok(true.to_any())
        );
        assert_eq!(
            call(
                crate::vm::String::from_utf8("a").into(),
                crate::vm::String::from_utf8("a").into()
            ),
            Ok(true.to_any())
        );
        let again = static_at(&rt, "Object.is");
        assert_eq!(is, again);
        assert!(is.same_value(&again));
        let is_nan = static_at(&rt, "Number.isNaN");
        assert_eq!(
            is_nan.clone().to_string(),
            Ok(crate::vm::String::from_utf8(
                "function isNaN() { [native code] }"
            ))
        );
        assert_ne!(is, is_nan);
        let entries = static_at(&rt, "Object.entries");
        assert_eq!(
            entries.clone().to_string(),
            Ok(crate::vm::String::from_utf8(
                "function entries() { [native code] }"
            ))
        );
        assert_eq!(
            Any::dot(
                entries.clone(),
                crate::vm::String::from_utf8("length").into()
            )
            .end(),
            Ok(1.0.to_any())
        );
        let pairs = entries
            .clone()
            .call(
                [crate::vm::String::from_utf8("ab").into()]
                    .to_array()
                    .to_any(),
            )
            .unwrap();
        assert_eq!(pairs.to_json(), Ok(r#"[["0","a"],["1","b"]]"#.into()));
        assert!(entries.call([].to_array().to_any()).is_err());
        for id in ["Object.assign", "Math.cbrt", "Object", "is", "toString", ""] {
            assert!(static_at(&rt, id).is_nullish(), "{id}");
        }
        let dot = at(&rt, "dot");
        let dispatch = |receiver: Any, key: &str| {
            dot.clone()
                .call(
                    [receiver, crate::vm::String::from_utf8(key).into()]
                        .to_array()
                        .to_any(),
                )
                .unwrap()
        };
        assert!(dispatch(1.0.to_any(), "startsWith").is_nullish());
        assert!(dispatch(crate::vm::String::from_utf8("abc").into(), "slice").is_nullish());
        let f = returns(7.0.to_any());
        let own: Any = [(crate::vm::String::from_utf8("startsWith"), f.clone())]
            .to_object()
            .to_any();
        assert_eq!(dispatch(own, "startsWith"), f);
        let on_abc = dispatch(crate::vm::String::from_utf8("abc").into(), "startsWith");
        assert_ne!(
            on_abc.clone().to_string(),
            Ok(crate::vm::String::from_utf8(
                "function startsWith() { [native code] }"
            ))
        );
        assert_eq!(
            on_abc.call(
                [crate::vm::String::from_utf8("bc").into(), 1.0.to_any()]
                    .to_array()
                    .to_any()
            ),
            Ok(true.to_any())
        );
    }

    /// A compiled read of a static: `static_read` asks the runtime's
    /// `static` for the id, the one closure however often it is read, and
    /// refuses an id the runtime answers no function for rather than
    /// answer `undefined` — the one refusal whatever the id names.
    #[test]
    fn static_read_by_path() {
        let rt: Any = runtime().unwrap();
        let is = static_read(&rt, "Object.is").unwrap();
        assert_eq!(is, static_at(&rt, "Object.is"));
        assert_eq!(static_read(&rt, "Object.is").unwrap(), is);
        assert_eq!(
            static_read(&rt, "Object.entries").unwrap(),
            static_at(&rt, "Object.entries")
        );
        assert_eq!(
            static_read(&rt, "Object.keys").unwrap(),
            static_at(&rt, "Object.keys")
        );
        for path in ["Object.assign", "Math.cbrt", "Object", "Math"] {
            assert_eq!(static_read(&rt, path), Err(error::no_static_function(path)));
        }
    }

    #[test]
    fn struct_eq_resumes_siblings() {
        let nested = |field: bool, element: bool| -> Any {
            let record = [
                (crate::vm::String::from_utf8("a"), true.to_any()),
                (crate::vm::String::from_utf8("b"), field.to_any()),
            ]
            .to_object();
            [record.to_any(), element.to_any()].to_array().to_any()
        };
        let compare = at(&runtime().unwrap(), "structEq");
        let left = nested(true, true);
        for (field, element) in [(true, true), (false, true), (true, false)] {
            let args = [left.clone(), nested(field, element)].to_array().to_any();
            assert_eq!(compare.clone().call(args), Ok((field && element).to_any()));
        }
    }

    #[test]
    fn struct_eq_at_depth() {
        fn nested(leaf: f64) -> Vec<Any> {
            let mut levels = [leaf.to_any()].to_vec();
            for _ in 0..10_000 {
                let array = [levels.last().unwrap().clone()].to_array().to_any();
                levels.push(
                    [(crate::vm::String::from_utf8("next"), array)]
                        .to_object()
                        .to_any(),
                );
            }
            levels
        }
        let compare = at(&runtime().unwrap(), "structEq");
        let mut left = nested(0.0);
        for leaf in [0.0, -0.0] {
            let mut right = nested(leaf);
            assert_eq!(
                compare.clone().call(
                    [left.last().unwrap().clone(), right.last().unwrap().clone()]
                        .to_array()
                        .to_any()
                ),
                Ok(leaf.is_sign_positive().to_any())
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
        let rt: Any = runtime().unwrap();
        let fround = static_read(&rt, "Math.fround").unwrap();
        assert_eq!(fround, static_at(&rt, "Math.fround"));
        assert_eq!(fround, static_read(&rt, "Math.fround").unwrap());
        assert_eq!(
            fround.clone().to_string(),
            Ok(crate::vm::String::from_utf8(
                "function fround() { [native code] }"
            ))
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
                .call([input.to_any()].to_array().to_any())
                .unwrap();
            assert!(result.same_value(&expected.to_any()), "input {input}");
        }
        for (input, expected) in [
            (
                crate::vm::String::from_utf8("1.337").into(),
                1.337_000_012_397_766_1,
            ),
            (crate::vm::String::from_utf8("-0").into(), -0.0),
            (true.to_any(), 1.0),
            (Nullish::Null.to_any(), 0.0),
            (Any::undefined(), f64::NAN),
        ] {
            let result = fround.clone().call([input].to_array().to_any()).unwrap();
            assert!(result.same_value(&expected.to_any()));
        }
        assert!(
            fround
                .clone()
                .call([].to_array().to_any())
                .unwrap()
                .same_value(&f64::NAN.to_any())
        );
        let extra = [(
            crate::vm::String::from_utf8("valueOf"),
            throws(crate::vm::String::from_utf8("must not convert").into()),
        )]
        .to_object()
        .to_any();
        assert_eq!(
            fround
                .clone()
                .call([1.0.to_any(), extra].to_array().to_any()),
            Ok(1.0.to_any())
        );
        assert!(
            fround
                .call([BigInt::from(1i64).to_any()].to_array().to_any())
                .is_err()
        );
        let missing: Any = [(
            crate::vm::String::from_utf8("static"),
            returns(Any::undefined()),
        )]
        .to_object()
        .to_any();
        assert_eq!(
            static_read(&missing, "Math.fround"),
            Err(error::no_static_function("Math.fround"))
        );
    }

    /// `Object.keys` is the shared runtime's function over native entries,
    /// with stable identity, standard function metadata and a fresh result.
    /// A runtime without its binding cannot supply a native fallback.
    #[test]
    fn object_keys_uses_the_common_runtime() {
        let rt: Any = runtime().unwrap();
        let keys = static_read(&rt, "Object.keys").unwrap();
        assert_eq!(keys, static_read(&rt, "Object.keys").unwrap());
        assert_eq!(
            keys.clone().to_string(),
            Ok(crate::vm::String::from_utf8(
                "function keys() { [native code] }"
            ))
        );
        assert_eq!(
            Any::dot(keys.clone(), crate::vm::String::from_utf8("length").into()).end(),
            Ok(1.0.to_any())
        );
        let input = [
            (crate::vm::String::from_utf8("b"), 1.0.to_any()),
            (crate::vm::String::from_utf8("10"), 2.0.to_any()),
            (crate::vm::String::from_utf8("2"), 3.0.to_any()),
            (crate::vm::String::from_utf8("u"), Any::undefined()),
            (crate::vm::String::from_utf8("__proto__"), 4.0.to_any()),
        ]
        .to_object()
        .to_any();
        let result = keys.clone().call([input].to_array().to_any()).unwrap();
        assert_eq!(
            result.to_json(),
            Ok(r#"["2","10","b","u","__proto__"]"#.into())
        );
        let first = keys
            .clone()
            .call(
                [crate::vm::String::from_utf8("").into()]
                    .to_array()
                    .to_any(),
            )
            .unwrap();
        let second = keys
            .call(
                [crate::vm::String::from_utf8("").into()]
                    .to_array()
                    .to_any(),
            )
            .unwrap();
        assert_ne!(first, second);
        assert!(static_read(&Any::undefined(), "Object.keys").is_err());
        let missing: Any = [(
            crate::vm::String::from_utf8("static"),
            returns(Any::undefined()),
        )]
        .to_object()
        .to_any();
        assert_eq!(
            static_read(&missing, "Object.keys"),
            Err(error::no_static_function("Object.keys"))
        );
    }

    /// `Object.values` projects the shared entries in order into a fresh
    /// array, retaining undefined entries and the identity of copied values.
    /// Nullish inputs throw, and a missing runtime binding has no native fallback.
    #[test]
    fn object_values_uses_the_common_runtime() {
        let rt: Any = runtime().unwrap();
        let values = static_read(&rt, "Object.values").unwrap();
        assert_eq!(values, static_at(&rt, "Object.values"));
        assert_eq!(values, static_read(&rt, "Object.values").unwrap());
        assert_eq!(
            values.clone().to_string(),
            Ok(crate::vm::String::from_utf8(
                "function values() { [native code] }"
            ))
        );
        assert_eq!(
            Any::dot(
                values.clone(),
                crate::vm::String::from_utf8("length").into()
            )
            .end(),
            Ok(1.0.to_any())
        );
        let child: Any = [(crate::vm::String::from_utf8("held"), 7.0.to_any())]
            .to_object()
            .to_any();
        let nested = [child.clone()].to_array().to_any();
        let function = throws(crate::vm::String::from_utf8("must not call").into());
        let input = [
            (crate::vm::String::from_utf8("b"), child.clone()),
            (crate::vm::String::from_utf8("10"), Any::undefined()),
            (crate::vm::String::from_utf8("2"), 2.0.to_any()),
            (crate::vm::String::from_utf8("__proto__"), nested.clone()),
            (crate::vm::String::from_utf8("last"), function.clone()),
        ]
        .to_object()
        .to_any();
        let result = values
            .clone()
            .call([input.clone()].to_array().to_any())
            .unwrap();
        assert_eq!(at(&result, "length"), 5.0.to_any());
        assert_eq!(at(&result, "0"), 2.0.to_any());
        assert_eq!(at(&result, "1"), Any::undefined());
        assert_eq!(at(&result, "2"), child);
        assert_eq!(at(&result, "3"), nested);
        assert_eq!(at(&result, "4"), function);
        assert_ne!(
            result,
            values.clone().call([input].to_array().to_any()).unwrap()
        );
        let first = values
            .clone()
            .call(
                [crate::vm::String::from_utf8("").into()]
                    .to_array()
                    .to_any(),
            )
            .unwrap();
        let second = values
            .clone()
            .call(
                [crate::vm::String::from_utf8("").into()]
                    .to_array()
                    .to_any(),
            )
            .unwrap();
        assert_ne!(first, second);
        for input in [Nullish::Null.to_any(), Any::undefined()] {
            assert!(values.clone().call([input].to_array().to_any()).is_err());
        }
        assert!(values.call([].to_array().to_any()).is_err());
        assert!(static_read(&Any::undefined(), "Object.values").is_err());
        let missing: Any = [(
            crate::vm::String::from_utf8("static"),
            returns(Any::undefined()),
        )]
        .to_object()
        .to_any();
        assert_eq!(
            static_read(&missing, "Object.values"),
            Err(error::no_static_function("Object.values"))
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
        let rt: Any = runtime().unwrap();
        let key: Any = crate::vm::String::from_utf8("startsWith").into();
        assert_eq!(
            1.0.to_any()
                .dot(key.clone())
                .option_call(&rt, || panic!("the arguments of a skipped call"))
                .end(),
            Ok(Any::undefined())
        );
        let abc: Any = crate::vm::String::from_utf8("abc").into();
        let args = || {
            Ok([crate::vm::String::from_utf8("ab").into()]
                .to_array()
                .to_any())
        };
        assert_eq!(
            abc.clone().dot(key.clone()).end_call(&rt, args),
            Ok(true.to_any())
        );
        assert_eq!(
            abc.clone().dot(key.clone()).option_call(&rt, args).end(),
            Ok(true.to_any())
        );
        assert_eq!(
            abc.clone().dot(key.clone()).end_call(&rt, || Ok([
                crate::vm::String::from_utf8("bc").into(),
                1.0.to_any()
            ]
            .to_array()
            .to_any())),
            Ok(true.to_any())
        );
        assert!(
            abc.clone()
                .dot(key.clone())
                .end_call(&rt, || Ok([
                    crate::vm::String::from_utf8("a").into(),
                    BigInt::from(0i64).to_any()
                ]
                .to_array()
                .to_any()))
                .is_err()
        );
        let boom = throws(crate::vm::String::from_utf8("A").into());
        let search: Any = [(crate::vm::String::from_utf8("toString"), boom)]
            .to_object()
            .to_any();
        assert_eq!(
            abc.dot(key)
                .end_call(&rt, || Ok([search, BigInt::from(0i64).to_any()]
                    .to_array()
                    .to_any())),
            Err(crate::vm::String::from_utf8("A").into())
        );
    }
}
