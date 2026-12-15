//! Count transient value and payload clones on the thread running each inspection.

use crate::vm::String;
use std::cell::Cell;

use crate::vm::{
    Any, BigInt, Constructor, Function, Index, Nullish, ToAny, ToArray, ToObject, Values,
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
            String::from_static(&crate::vm::known_strings::EMPTY).into(),
            false,
            "string",
            false,
            false,
            false,
        ),
        (
            String::from_utf8("hello").into(),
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
            assert_eq!(value.typeof_(), String::from_utf8(tag).into());
            assert_eq!(value.instanceof_(Constructor::Array), array.to_any());
            assert_eq!(!&value, (!truthy).to_any());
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

    let text: Any = String::from_utf8("hello").into();
    borrowed(|| {
        assert_eq!(text, String::from_utf8("hello").into());
        assert_ne!(text, String::from_utf8("other").into());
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
    let text: Any = String::from_utf8("hello").into();
    assert_eq!(borrowed(|| format!("{text:?}")), "\"hello\"");
    assert_eq!(text, String::from_utf8("hello").into());
    let nested: Any = [text].to_array().to_any();
    assert_eq!(borrowed(|| format!("{nested:?}")), "[\"hello\"]");
    assert!(nested.to_boolean());
    let obj = [(String::from_utf8("key"), n(7.0))].to_object().to_any();
    assert_eq!(borrowed(|| format!("{obj:?}")), "{(\"key\", 7.0)}");
}

/// A call leaves its callee with the caller, and the function it runs looks
/// at a slot of its frame and at its arguments where they are.
#[test]
fn a_call_borrows_its_callee_and_lends_its_slots() {
    let passed: Any = String::from_utf8("passed").into();
    let f = Function::static_function(
        |this, args| {
            let is = |value: &Any, text| *value == String::from_utf8(text).into();
            let seen = is(&this.frame().lend(0), "captured")
                && is(&Any::lend_argument(args, 0), "passed")
                && Any::lend_argument(args, 1).is_nullish();
            seen.to_any()
        },
        1,
        [String::from_utf8("captured").into()],
        None,
    )
    .to_any();
    let receiver = n(0.0);
    let array = [passed.clone()].to_array().to_any();
    for _ in 0..2 {
        assert_eq!(borrowed(|| f.call_refs(&[&passed])), true.to_any());
        assert_eq!(
            borrowed(|| f.call_slice(core::slice::from_ref(&passed))),
            true.to_any()
        );
        assert_eq!(
            borrowed(|| f.call_args(Values::Receiver(&receiver, &[]))),
            false.to_any()
        );
    }
    assert_eq!(borrowed(|| f.call(array)), true.to_any());
    borrowed(|| {
        crate::vm::test::assert_throws(
            || passed.call_refs(&[]),
            crate::vm::error::unexpected_type(),
        )
    });
}

/// A member access looks at its receiver where it is. A read that finds a
/// property copies that value and nothing else.
#[test]
fn member_access_borrows_its_receiver() {
    let object = [(String::from_utf8("a"), [].to_array().to_any())]
        .to_object()
        .to_any();
    let key = |name| -> Any { String::from_utf8(name).into() };
    let runtime = Any::undefined();
    let absent = Any::undefined();
    assert_eq!(borrowed(|| object.dot(key("b")).end()), absent);
    assert_eq!(borrowed(|| object.option_dot(|| key("b")).end()), absent);
    assert_eq!(
        borrowed(|| object.member_present(key("b"), &runtime)),
        false.to_any()
    );
    let before = CLONES.get();
    let found = object.dot(key("a")).end();
    // The value, and the array it holds.
    assert_eq!(CLONES.get() - before, 2);
    assert!(found.to_boolean());
}

/// `||` and `&&` decide on the operand they hold, then return it or drop it.
#[test]
fn logical_operators_decide_on_the_operand_they_hold() {
    let text = || -> Any { String::from_utf8("hello").into() };
    let zero = || BigInt::from(0u64).to_any();
    let (kept, dropped) = (text(), zero());
    assert_eq!(borrowed(|| kept.logical_or(|| n(1.0))), text());
    assert_eq!(borrowed(|| dropped.logical_or(|| n(1.0))), n(1.0));
    let (kept, dropped) = (zero(), text());
    assert_eq!(borrowed(|| kept.logical_and(|| n(1.0))), zero());
    assert_eq!(borrowed(|| dropped.logical_and(|| n(1.0))), n(1.0));
}

#[test]
fn in_borrows_the_receiver_and_never_reads_a_value() {
    use crate::vm::{Object, StaticAny, StaticObject, descriptor_loads, known_strings};

    static OBJECT: StaticObject =
        StaticObject(&[(&known_strings::ZERO, StaticAny::Nullish(Nullish::Undefined))]);
    let array = [[].to_object().to_any()].to_array().to_any();
    let object = [(String::from_utf8("0"), [].to_array().to_any())]
        .to_object()
        .to_any();
    let literal = Object::from_static(&OBJECT).to_any();
    let check = |value: &Any, name: &str, expected: bool| {
        let key = String::from_utf8(name);
        let before = descriptor_loads();
        assert_eq!(borrowed(|| value.in_(&key)), expected.to_any());
        assert_eq!(descriptor_loads(), before);
    };
    for value in [&array, &object, &literal] {
        check(value, "0", true);
        check(value, "1", false);
        check(value, "toString", false);
    }
    for key in ["00", "01", "-0", "+0", "0.0", "4294967296"] {
        check(&array, key, false);
    }
    check(&array, "length", true);
    check(&object, "length", false);
    check(&function(), "length", true);
    check(&function(), "0", false);
    let length = String::from_utf8("length");
    for value in [
        Any::undefined(),
        Nullish::Null.to_any(),
        String::from_utf8("abc").into(),
        n(1.0),
        true.to_any(),
        BigInt::from(1u64).to_any(),
    ] {
        borrowed(|| {
            crate::vm::test::assert_throws(
                || value.in_(&length),
                String::from_utf8("in: not an object").into(),
            )
        });
    }
}

/// A walk over a list of triples through views counts no reference: neither
/// the step to the rest, nor the item that is compared, nor the call that is
/// handed one. Only the value that is kept is a copy.
#[test]
fn a_view_walks_a_list_and_counts_nothing() {
    let key = |name| -> Any { String::from_utf8(name).into() };
    let list = ["a", "b", "c"]
        .into_iter()
        .fold(Nullish::Null.to_any(), |rest, name| {
            [key(name), [n(1.0)].to_array().to_any(), rest]
                .to_array()
                .to_any()
        });
    let same = Function::static_function(
        |_, args| (*Any::local_argument(args, 0).lend() == *args.local(1).lend()).to_any(),
        2,
        [].to_array(),
        None,
    )
    .to_any();
    let wanted = key("a");
    let found = borrowed(|| {
        let mut at = list.local();
        loop {
            if at.lend().is_nullish() {
                return None;
            }
            let name = at.dot(Index::Element(0));
            if same
                .call_refs(&[&name.lend(), &wanted.local().lend()])
                .to_boolean()
            {
                return Some(at.dot(Index::Element(1)));
            }
            at = at.dot(Index::Element(2));
        }
    });
    let before = CLONES.get();
    let kept = found.unwrap().to_any();
    // The value, and the array it holds.
    assert_eq!(CLONES.get() - before, 2);
    assert_eq!(kept.dot_index(Index::Element(0)).end(), n(1.0));
}
