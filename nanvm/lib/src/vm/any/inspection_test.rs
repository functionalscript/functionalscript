//! Count transient value and payload clones on the thread running each inspection.

use std::cell::Cell;

use crate::{
    l0,
    vm::{Any, BigInt, Constructor, Function, Nullish, ToAny, ToArray, ToObject},
};

thread_local! {
    static CLONES: Cell<usize> = const { Cell::new(0) };
}

pub(crate) fn record_clone() {
    CLONES.set(CLONES.get().wrapping_add(1));
}

#[track_caller]
fn borrowed<T>(read: impl FnOnce() -> T) -> T {
    let before = CLONES.get();
    let result = read();
    assert_eq!(CLONES.get(), before, "inspection cloned a value or payload");
    result
}

fn n(value: f64) -> Any {
    value.to_any()
}

fn function() -> Any {
    Function::static_function(
        |_, _| panic!("inspection called a function"),
        0,
        [].to_array(),
        None,
    )
    .to_any()
}

#[test]
fn inspect_each_variant() {
    for (value, truthy, tag, nullish, nan, array) in [
        (Any::undefined(), false, "undefined", true, false, false),
        (Nullish::Null.to_any(), false, "object", true, false, false),
        (false.to_any(), false, "boolean", false, false, false),
        (true.to_any(), true, "boolean", false, false, false),
        (n(-0.0), false, "number", false, false, false),
        (n(f64::NAN), false, "number", false, true, false),
        (n(-1.0), true, "number", false, false, false),
        (n(f64::INFINITY), true, "number", false, false, false),
        (
            crate::vm::String::from_static(&crate::vm::known_strings::EMPTY).into(),
            false,
            "string",
            false,
            false,
            false,
        ),
        (
            crate::vm::String::from_utf8("hello").into(),
            true,
            "string",
            false,
            false,
            false,
        ),
        (
            BigInt::from(0u64).to_any(),
            false,
            "bigint",
            false,
            false,
            false,
        ),
        (
            BigInt::from(1u64).to_any(),
            true,
            "bigint",
            false,
            false,
            false,
        ),
        ([].to_array().to_any(), true, "object", false, false, true),
        ([].to_object().to_any(), true, "object", false, false, false),
        (function(), true, "function", false, false, false),
    ] {
        borrowed(|| {
            assert_eq!(value.is_nullish(), nullish);
            assert_eq!(value.is_nan(), nan);
            assert_eq!(value.to_boolean(), truthy);
            assert_eq!(
                value.typeof_(),
                Ok(crate::vm::String::from_utf8(tag).into())
            );
            assert_eq!(value.instanceof_(Constructor::Array), Ok(array.to_any()));
            assert_eq!(!&value, Ok((!truthy).to_any()));
            assert_eq!(value.to_boolean(), truthy);
        });
    }
}

#[test]
fn inspect_equality() {
    let zero = n(0.0);
    let negative_zero = n(-0.0);
    let nan = n(f64::NAN);
    let another_nan = n(f64::NAN);
    borrowed(|| {
        assert_eq!(zero, negative_zero);
        assert!(!zero.same_value(&negative_zero));
        assert!(zero.same_value_zero(&negative_zero));
        assert_ne!(nan, another_nan);
        assert!(nan.same_value(&another_nan));
        assert!(nan.same_value_zero(&another_nan));
        assert!(!nan.same_value_zero(&zero));
    });

    let text: Any = crate::vm::String::from_utf8("hello").into();
    borrowed(|| {
        assert_eq!(text, crate::vm::String::from_utf8("hello").into());
        assert_ne!(text, crate::vm::String::from_utf8("other").into());
        assert!(text.is_str("hello"));
        assert!(!text.is_str("hell"));
        assert!(!text.same_value(&zero));
    });

    for (value, other) in [
        ([].to_array().to_any(), [].to_array().to_any()),
        ([].to_object().to_any(), [].to_object().to_any()),
        (function(), function()),
    ] {
        borrowed(|| {
            assert!(PartialEq::eq(&value, &value));
            assert!(value.same_value(&value));
            assert!(value.same_value_zero(&value));
            assert_ne!(value, other);
            assert!(!value.same_value(&other));
            assert!(!value.same_value_zero(&other));
        });
    }
}

#[test]
fn inspect_defined() {
    assert!(borrowed(|| Any::undefined().defined()).is_none());
    let null = Nullish::Null.to_any();
    let null = borrowed(|| null.defined()).unwrap();
    assert!(null.is_nullish());
    let object = [].to_object().to_any();
    let object = borrowed(|| object.defined()).unwrap();
    assert!(object.to_boolean());
}

#[test]
fn inspect_debug() {
    let value = n(7.0);
    assert_eq!(borrowed(|| format!("{value:?}")), "7.0");
    assert_eq!(value, n(7.0));
    let text: Any = crate::vm::String::from_utf8("hello").into();
    assert_eq!(borrowed(|| format!("{text:?}")), "\"hello\"");
    assert!(text.is_str("hello"));
    let nested: Any = [text].to_array().to_any();
    assert_eq!(borrowed(|| format!("{nested:?}")), "[\"hello\"]");
    assert!(nested.to_boolean());
    let obj = [(crate::vm::String::from_utf8("key"), n(7.0))]
        .to_object()
        .to_any();
    assert_eq!(borrowed(|| format!("{obj:?}")), "{(\"key\", 7.0)}");
}

#[test]
fn l0_kind_borrows_an_owned_string() {
    let text: Any = crate::vm::String::from_utf8("hello").into();
    assert_eq!(borrowed(|| l0::kind(&text)), l0::Kind::String);
    assert!(text.is_str("hello"));
}
