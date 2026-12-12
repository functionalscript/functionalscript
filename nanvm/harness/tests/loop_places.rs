//! Loops that are not their function's last operation, each compiled to a
//! Rust loop where it stands: `fixtures/loop-places.mjs`, called with
//! arguments the compiler never saw. The default export, the same functions
//! over a few rounds, is the shared Node/interpreter corpus's.

use nanvm_harness::{Action, fixtures::loop_places, run};
use nanvm_lib::vm::{ToAny, ToArray};

#[test]
fn a_loop_after_a_loop() {
    for (name, n, expected) in [
        ("row", 1000.0, "[1000,1000]"),
        (
            "wide",
            40.0,
            "[41,42,43,44,45,31,32,33,34,35,36,37,38,39,40,41,42]",
        ),
    ] {
        assert_eq!(
            run(
                loop_places::module,
                name,
                Action::Call([n.to_any()].to_array())
            ),
            Ok(expected.into()),
            "{name}"
        );
    }
    let items = [1.0.to_any(), 2.0.to_any(), 3.0.to_any()].to_array();
    assert_eq!(
        run(
            loop_places::module,
            "folded",
            Action::Call([items.to_any()].to_array())
        ),
        Ok("[6,6]".into())
    );
}

#[test]
fn a_loop_in_a_loop_and_two_breaks() {
    for (name, n, m, expected) in [
        ("nested", 30.0, 40.0, "[339300,30]"),
        ("found", 9.0, 9.0, "[1,7]"),
        ("found", 2.0, 2.0, "null"),
        ("rounds", 40.0, 1.0, "821"),
        ("breaks", 1000.0, 400.0, "[400,800]"),
        ("breaks", 400.0, 1000.0, "[400,800]"),
    ] {
        assert_eq!(
            run(
                loop_places::module,
                name,
                Action::Call([n.to_any(), m.to_any()].to_array())
            ),
            Ok(expected.into()),
            "{name}({n}, {m})"
        );
    }
}

#[test]
fn a_loop_in_a_branch() {
    for (name, condition, expected) in [
        ("branch", true, "[1000,1000]"),
        ("branch", false, "[1000]"),
        ("arm", true, "[5]"),
        ("arm", false, "[1000]"),
    ] {
        assert_eq!(
            run(
                loop_places::module,
                name,
                Action::Call([1000.0.to_any(), condition.to_any()].to_array())
            ),
            Ok(expected.into()),
            "{name}({condition})"
        );
    }
}
