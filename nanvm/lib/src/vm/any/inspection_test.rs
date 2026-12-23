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
            assert_eq!(value.view().to_boolean(), truthy);
            assert_eq!(value.view().typeof_(), String::from_utf8(tag).into());
            assert_eq!(value.view().instanceof_(Constructor::Array), array.to_any());
            assert_eq!(!value.view(), (!truthy).to_any());
            assert_eq!(value.view().to_boolean(), truthy);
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
    assert!(object.view().to_boolean());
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
    assert!(nested.view().to_boolean());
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
            let seen = is(&this.frame().view(0), "captured")
                && is(&Any::view_argument(args, 0), "passed")
                && Any::view_argument(args, 1).is_nullish();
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
        assert_eq!(
            borrowed(|| f.view().call_args(Values::new(&[passed.view()]))),
            true.to_any()
        );
        assert_eq!(
            borrowed(|| f.view().call_args(core::slice::from_ref(&passed).into())),
            true.to_any()
        );
        assert_eq!(
            borrowed(|| f.view().call_args(Values::new(&[receiver.view()]))),
            false.to_any()
        );
    }
    assert_eq!(borrowed(|| f.view().call(array)), true.to_any());
    borrowed(|| {
        crate::vm::test::assert_throws(
            || passed.view().call_args(Values::new(&[])),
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
    assert_eq!(borrowed(|| object.view().dot_key(key("b")).end()), absent);
    assert_eq!(
        borrowed(|| object.view().option_dot_key(|| key("b")).end()),
        absent
    );
    assert_eq!(
        borrowed(|| object.view().member_present_key(key("b"), runtime.view())),
        false.to_any()
    );
    let before = CLONES.get();
    let found = object.view().dot_key(key("a")).end();
    // Keeping the value counts one reference.
    assert_eq!(CLONES.get() - before, 1);
    assert!(found.view().to_boolean());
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
fn borrowed_logical_operators_select_lazily() {
    let yes = function();
    let no = BigInt::from(0u64).to_any();
    let other = function();
    borrowed(|| {
        assert!(
            yes.view()
                .logical_or_view(|| panic!())
                .strict_eq(yes.view())
        );
        assert!(no.view().logical_and_view(|| panic!()).strict_eq(no.view()));
        assert!(
            yes.view()
                .logical_and_view(|| other.view())
                .strict_eq(other.view())
        );
        assert!(
            no.view()
                .logical_or_view(|| other.view())
                .strict_eq(other.view())
        );
        assert_eq!(yes.view().logical_and(|| n(1.0)), n(1.0));
        assert_eq!(no.view().logical_or(|| n(2.0)), n(2.0));
    });
    let kept = yes.view().logical_or(|| panic!());
    assert!(kept.view().strict_eq(yes.view()));
    assert_eq!(no.view().logical_and(|| panic!()), no);
}

#[test]
fn in_borrows_the_receiver_and_never_reads_a_value() {
    use crate::vm::{Object, StaticAny, StaticObject, known_strings};

    static OBJECT: StaticObject<1> =
        StaticObject::new([(&known_strings::ZERO, StaticAny::nullish(Nullish::Undefined))]);
    let array = [[].to_object().to_any()].to_array().to_any();
    let object = [(String::from_utf8("0"), [].to_array().to_any())]
        .to_object()
        .to_any();
    let literal = Object::from_static(&OBJECT).to_any();
    let check = |value: &Any, name: &str, expected: bool| {
        let key = String::from_utf8(name);
        assert_eq!(borrowed(|| value.view().in_(&key)), expected.to_any());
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
                || value.view().in_(&length),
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
        |_, args| Any::view_argument(args, 0).strict_eq(args.view(1)).to_any(),
        2,
        [].to_array(),
        None,
    )
    .to_any();
    let wanted = key("a");
    let found = borrowed(|| {
        let mut at = list.view();
        loop {
            if at.is_nullish() {
                return None;
            }
            let name = at.dot(Index::Element(0));
            if same
                .view()
                .call_args(Values::new(&[name, wanted.view()]))
                .view()
                .to_boolean()
            {
                return Some(at.dot(Index::Element(1)));
            }
            at = at.dot(Index::Element(2));
        }
    });
    let before = CLONES.get();
    let kept = found.unwrap().to_any();
    // Keeping the value counts one reference.
    assert_eq!(CLONES.get() - before, 1);
    assert_eq!(kept.view().dot_index(Index::Element(0)).end(), n(1.0));
}

#[test]
fn container_reads_and_known_callbacks_borrow_heap_values() {
    let key = String::from_utf8("a dynamic property name");
    let obj = [(
        key.clone(),
        String::from_utf8("a dynamic string value").to_any(),
    )]
    .to_object();
    let array = [obj.to_any()].to_array();
    let name = key.clone().to_any();
    let callback = Function::static_function(
        |_, args| Any::view_argument(args, 0).try_object().is_some().to_any(),
        1,
        [],
        None,
    )
    .to_any();
    borrowed(|| {
        assert_eq!(array.item(0), array.argument(0));
        assert!(array.item(0).has_entry(name.view()));
        assert!(array.item(0).entry(name.view()).try_string().is_some());
        let obj = array.item(0).try_object().unwrap();
        assert!(obj.own_property(&key).unwrap().try_string().is_some());
        assert!(
            array
                .view()
                .known_dot(&crate::vm::member_functions::EVERY)
                .end_call(|| [callback])
                .view()
                .to_boolean()
        );
    });
}

#[test]
fn borrowed_numeric_inputs() {
    let left = String::from_utf8("00000000000000000000000000000012").to_any();
    let right = String::from_utf8("00000000000000000000000000000003").to_any();
    let (a, b) = (left.view(), right.view());
    let array = [n(1.0), n(2.0), n(3.0), n(4.0)].to_array();
    borrowed(|| {
        assert_eq!(a.to_number(), 12.0.into());
        assert_eq!(a - b, n(9.0));
        assert_eq!(a * b, n(36.0));
        assert_eq!(a / b, n(4.0));
        assert_eq!(a.gt(b), true.to_any());
        assert_eq!(*array.at(b), n(4.0));
        assert_eq!(*array.view().dot(Index::Number(b.number_value())), n(4.0));
    });
    assert_eq!(borrowed(|| a + b), left.clone() + right.clone());
    assert_eq!(borrowed(|| a.bigint()), left.bigint());
}

#[test]
fn bigint_operators_lend_their_words() {
    use crate::vm::unstable::bigint_any_words;
    let x = bigint_any_words(false, &[2, 3]);
    let y = bigint_any_words(false, &[2]);
    let (a, b) = (x.view(), y.view());
    let observed = borrowed(|| {
        [
            a + b,
            a - b,
            a * b,
            a / b,
            a % b,
            a & b,
            a | b,
            a ^ b,
            a << b,
            a >> b,
            a.pow(b),
            -a,
            a.bitwise_not(),
            a.lt(b),
        ]
    });
    assert_eq!(
        observed,
        [
            x.clone() + y.clone(),
            x.clone() - y.clone(),
            x.clone() * y.clone(),
            x.clone() / y.clone(),
            x.clone() % y.clone(),
            x.clone() & y.clone(),
            x.clone() | y.clone(),
            x.clone() ^ y.clone(),
            x.clone() << y.clone(),
            x.clone() >> y.clone(),
            x.clone().pow(y.clone()),
            -x.clone(),
            x.clone().bitwise_not(),
            x.lt(y),
        ]
    );
}

#[test]
fn borrowed_coercions_preserve_throws() {
    use crate::vm::{
        error,
        test::{assert_throws, function::throws},
    };
    let object = |v| {
        [(String::from_utf8("valueOf"), throws(v))]
            .to_object()
            .to_any()
    };
    let first = object(n(1.0));
    let second = object(n(2.0));
    assert_throws(|| first.view() + second.view(), n(1.0));
    assert_throws(|| first.view() - second.view(), n(1.0));
    assert_throws(|| first.view().gt(second.view()), n(1.0));
    let big = BigInt::from(7u64).to_any();
    assert_throws(
        || big.view() * n(1.0).view(),
        error::mixed_numeric_operands(),
    );
    assert_throws(|| big.view().to_number(), error::bigint_to_number());
    assert_eq!(big.view().number_value(), 7.into());
}

#[test]
fn native_slots_and_fold_borrow_heap_values() {
    use crate::vm::{
        Array,
        unstable::{string_any, try_fold_body},
    };
    let text = string_any("00000000000000000000000000001234");
    let items = [text.clone(), text.clone()].to_array();
    let slots = Values::from(&items);
    borrowed(|| {
        assert_eq!(slots.get(0), Some(text.view()));
        assert_eq!(slots.item(1), text.view());
        assert!(slots.skip(1).eq([text.view()]));
        assert_eq!(
            slots.iter().map(|v| f64::from(v.to_number())).sum::<f64>(),
            2468.0
        );
    });
    let step = Function::static_function(
        |_, args| {
            assert_eq!(args.item(0).to_number(), 1234.0.into());
            assert_eq!(args.item(1).to_number(), 1234.0.into());
            [
                false.to_any(),
                string_any("00000000000000000000000000001234"),
            ]
            .to_array()
            .to_any()
        },
        2,
        Array::default(),
        None,
    );
    let finish = Function::static_function(
        |_, args| args.item(0).to_number().to_any(),
        1,
        Array::default(),
        None,
    );
    let fold = try_fold_body();
    let args = [
        step.view().any(),
        finish.view().any(),
        items.view(),
        text.view(),
    ];
    assert_eq!(
        borrowed(|| fold.view().call_args(Values::new(&args))),
        n(1234.0)
    );
}

#[test]
fn member_argument_views_survive_dispatch() {
    use crate::vm::{member_functions as members, unstable::string_any};
    let pos = string_any("00000000000000000000000000000001");
    let text = string_any("abcdefghijklmnop");
    let values = [text.clone(), pos.clone()].to_array();
    let key = string_any("includes");
    let runtime = Any::undefined();
    borrowed(|| {
        let result = text
            .view()
            .known_dot(&members::CHAR_CODE_AT)
            .end_call_with(|call| call(Values::new(&[pos.view()])));
        assert_eq!(result, n(98.0));
        assert!(
            values
                .view()
                .known_dot(&members::INCLUDES)
                .option_call_with(|call| call(Values::new(&[pos.view()])))
                .end()
                .view()
                .to_boolean()
        );
        assert!(
            values
                .view()
                .dot_view(key.view())
                .end_call_with(runtime.view(), |call| { call(Values::new(&[text.view()])) })
                .view()
                .to_boolean()
        );
    });
    let skipped = runtime
        .view()
        .option_known_dot(&members::SLICE)
        .call_with(|_| panic!("skipped call evaluated arguments"))
        .end();
    assert!(skipped.is_undefined());
    let skipped = runtime
        .view()
        .option_dot_view(|| panic!("skipped access evaluated key"))
        .option_call_with(runtime.view(), |_| {
            panic!("skipped call evaluated arguments")
        })
        .end();
    assert!(skipped.is_undefined());
}

#[test]
fn spread_sources_are_borrowed() {
    use crate::vm::unstable::{spread_array, spread_entries_view, spread_item_view, spread_object};
    let array = [n(1.0)].to_array().to_any();
    let object = [(String::from_utf8("key"), n(2.0))].to_object().to_any();
    let item = borrowed(|| spread_item_view(array.view()));
    let entry = borrowed(|| spread_entries_view(object.view()));
    assert!(spread_array([item]).is_array());
    assert!(spread_object([entry]).view().try_object().is_some());
}

#[test]
fn destructuring() {
    use crate::vm::{
        error,
        test::assert_throws,
        unstable::{destructure, string_any},
    };
    let array = [n(1.0)].to_array().to_any();
    borrowed(|| assert!(destructure(array.view()).view().strict_eq(array.view())));
    let text = string_any("a😀");
    let chars = destructure(text.view());
    assert!(
        chars
            .view()
            .dot(Index::Element(1))
            .strict_eq(string_any("😀").view())
    );
    assert_throws(
        || destructure(n(0.0).view()).view().to_any(),
        error::not_iterable(),
    );
}

#[test]
fn borrowed_string_patterns() {
    use crate::vm::unstable::string_any;
    let text = String::from_utf8("😀xyxy");
    let pattern = string_any("xy");
    let template = string_any("<$&>");
    let replaced = borrowed(|| text.replace(pattern.view(), template.view()));
    assert_eq!(replaced, String::from_utf8("😀<xy>xy"));

    let callback = Function::static_function(
        |_, args| {
            assert_eq!(args.len(), 3);
            assert!(args.view(0).strict_eq(string_any("xy").view()));
            assert!(args.view(2).strict_eq(string_any("😀xyxy").view()));
            args.view(1).to_number().to_any()
        },
        3,
        [].to_array(),
        None,
    )
    .to_any();
    let result = borrowed(|| text.replace_all(pattern.view(), callback.view()));
    assert_eq!(result, String::from_utf8("😀24"));

    let separator = [function()].to_array().to_any();
    let pieces = borrowed(|| text.split(separator.view(), n(0.0).view()));
    assert!(Values::from(&pieces).is_empty());
}
