//! Functions that are used only once, each compiled to its body where its one
//! call stood: `fixtures/inline-once.mjs`, called with arguments the compiler
//! never saw. The default export, the same functions over a few arguments, is
//! the shared Node/interpreter corpus's.

use nanvm_harness::{Action, RunError, fixtures::inline_once, run};
use nanvm_lib::vm::{Array, String, ToAny, ToArray};

fn call(name: &str, arguments: Array) -> Result<std::string::String, RunError> {
    run(inline_once::module, name, Action::Call(arguments))
}

/// The JSON of what a call threw.
fn thrown(name: &str, arguments: Array) -> std::string::String {
    match call(name, arguments) {
        Err(RunError::Thrown(value)) => value.to_json().unwrap(),
        other => panic!("{name}: {other:?}"),
    }
}

#[test]
fn a_body_stands_where_its_call_stood() {
    for (name, n, expected) in [
        ("fewer", 7.0, "[7]"),
        ("round", 1000.0, "[1000000,1000]"),
        ("nested", 40.0, "[120]"),
        ("chain", 50.0, "[153]"),
        ("looped", 1000.0, "[2000,1000]"),
        ("handed", 40.0, "[81]"),
        ("constants", 40.0, "[79,40]"),
        ("builtin", 40.0, "[40,39,40]"),
    ] {
        assert_eq!(
            call(name, [n.to_any()].to_array()),
            Ok(expected.into()),
            "{name}"
        );
    }
    for (n, expected) in [(7.0, r#"["big",7]"#), (3.0, "[[6],3]"), (1.0, r#"["z",1]"#)] {
        let z = String::from_utf8("z").to_any();
        assert_eq!(
            call("early", [n.to_any(), z].to_array()),
            Ok(expected.into()),
            "early({n})"
        );
    }
    for (condition, expected) in [(true, "[61]"), (false, "[2]")] {
        assert_eq!(
            call("captured", [condition.to_any(), 30.0.to_any()].to_array()),
            Ok(expected.into()),
            "captured({condition})"
        );
    }
}

#[test]
fn arguments_come_first_and_in_their_order() {
    let pair = |a: bool, b: bool| [a.to_any(), b.to_any()].to_array();
    assert_eq!(call("order", pair(true, true)), Ok("2".into()));
    assert_eq!(call("eager", pair(true, true)), Ok("[2]".into()));
    assert_eq!(call("eager", pair(false, true)), Ok("[0]".into()));
    assert_eq!(call("arm", pair(false, false)), Ok("[0]".into()));
    assert_eq!(call("arm", pair(true, true)), Ok("[1]".into()));
    if cfg!(panic = "unwind") {
        assert_eq!(thrown("order", pair(false, false)), r#""first""#);
        assert_eq!(thrown("order", pair(true, false)), r#""second""#);
        assert_eq!(thrown("eager", pair(false, false)), r#""argument""#);
        assert_eq!(thrown("arm", pair(true, false)), r#""body""#);
    }
}

#[test]
fn what_stays_a_function_is_called_as_it_was() {
    for (name, n, expected) in [
        ("twice", 40.0, "[41,42]"),
        ("recursive", 10.0, "[3628800]"),
        ("defaulted", 40.0, "[120,40]"),
    ] {
        assert_eq!(
            call(name, [n.to_any()].to_array()),
            Ok(expected.into()),
            "{name}"
        );
    }
}
