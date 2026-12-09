//! Deferred callable bodies are compiled from raw FAST, without interpreting
//! them during generation. Native calls observe their owning transfers.

// Raw structured empty branches and one-pass transfer regions remain intact;
// these semantic fixtures require no optimizer to remove that structure.
#[allow(clippy::needless_else, clippy::never_loop)]
mod deferred {
    include!("../gen.fast/deferred_owning_tail_calls.rs");
}

use nanvm_lib::{
    common::sized_index::SizedIndex,
    vm::{Any, Array, Function, Nullish, Object, ToAny, ToArray, unstable::string_any},
};

fn exports() -> Object {
    nanvm_lib::vm::exports(deferred::module).unwrap()
}

fn function(exports: &Object, name: &str) -> Function {
    Function::try_from(
        exports
            .own_property(&nanvm_lib::vm::String::from_utf8(name))
            .unwrap(),
    )
    .unwrap()
}

#[test]
fn deferred_owning_returns_run_deeply_through_loops_and_aliases() {
    let exports = exports();
    for name in [
        "terminal",
        "ordinary",
        "nestedRecipe",
        "insideAlias",
        "outsideAlias",
    ] {
        let call = function(&exports, name);
        assert_eq!(call.length(), 1);
        for n in [0.0, 100_001.0] {
            assert_eq!(
                call.call([n.to_any()].to_array()).unwrap().to_json(),
                Ok("7".into()),
                "{name}({n})"
            );
        }
    }
}

#[test]
fn local_loop_state_restarts_before_each_deferred_tail_call() {
    let call = function(&exports(), "localReset");
    assert_eq!(call.length(), 2);
    for (n, expected) in [(3.0, "8"), (100_001.0, "200004")] {
        assert_eq!(
            call.call([n.to_any(), 0.0.to_any()].to_array())
                .unwrap()
                .to_json(),
            Ok(expected.into())
        );
    }
}

#[test]
fn selected_tail_values_read_one_argument_snapshot() {
    let call = function(&exports(), "tailValues");
    assert_eq!(call.length(), 3);
    for (n, expected) in [(0.0, "[1,2]"), (100_001.0, "[2,1]")] {
        assert_eq!(
            call.call([n.to_any(), 1.0.to_any(), 2.0.to_any()].to_array())
                .unwrap()
                .to_json(),
            Ok(expected.into())
        );
    }

    let left = [11.0.to_any()].to_array().to_any();
    let right = [22.0.to_any()].to_array().to_any();
    for (n, first, second) in [
        (0.0, left.clone(), right.clone()),
        (3.0, right.clone(), left.clone()),
    ] {
        let result = Array::try_from(
            call.call([n.to_any(), left.clone(), right.clone()].to_array())
                .unwrap(),
        )
        .unwrap();
        assert_eq!(result.item(0), first);
        assert_eq!(result.item(1), second);
    }
    let shared = Array::try_from(
        call.call([2.0.to_any(), left.clone(), left.clone()].to_array())
            .unwrap(),
    )
    .unwrap();
    assert_eq!(shared.item(0), left);
    assert_eq!(shared.item(1), left);
}

#[test]
fn captures_keep_their_creating_invocation() {
    let call = function(&exports(), "captures");
    assert_eq!(call.length(), 2);
    let first: Array = call
        .call([100_001.0.to_any(), Nullish::Null.to_any()].to_array())
        .unwrap()
        .try_into()
        .unwrap();
    let second: Array = call
        .call([2.0.to_any(), Nullish::Null.to_any()].to_array())
        .unwrap()
        .try_into()
        .unwrap();
    for result in [&first, &second] {
        assert_eq!(result.clone().to_any().to_json(), Ok("[[0],[1]]".into()));
        assert_ne!(result.item(0), result.item(1));
    }
    assert_ne!(first.item(0), second.item(0));
    assert_ne!(first.item(1), second.item(1));
}

#[test]
fn rest_snapshots_stay_shared_within_one_invocation() {
    let call = function(&exports(), "rest");
    assert_eq!(call.length(), 2);
    let first: Array = call
        .call([100_001.0.to_any(), Nullish::Null.to_any(), 9.0.to_any()].to_array())
        .unwrap()
        .try_into()
        .unwrap();
    assert_ne!(first.item(0), first.item(1));
    assert_eq!(first.item(1), first.item(2));
    assert_eq!(first.item(0).to_json(), Ok("[9]".into()));
    assert_eq!(first.item(1).to_json(), Ok("[9]".into()));
    let held = Function::try_from(first.item(3)).unwrap();
    assert_eq!(held.call([].to_array()).unwrap(), first.item(1));

    let second: Array = call
        .call([2.0.to_any(), Nullish::Null.to_any(), 9.0.to_any()].to_array())
        .unwrap()
        .try_into()
        .unwrap();
    assert_ne!(second.item(0), second.item(1));
    assert_eq!(second.item(1), second.item(2));
    assert_ne!(first.item(1), second.item(1));
    assert_eq!(held.call([].to_array()).unwrap(), first.item(1));
}

#[test]
fn rest_snapshots_preserve_opaque_elements_and_fresh_empty_arrays() {
    let call = function(&exports(), "rest");
    let element = [9.0.to_any()].to_array().to_any();
    let populated = Array::try_from(
        call.call([2.0.to_any(), Nullish::Null.to_any(), element.clone()].to_array())
            .unwrap(),
    )
    .unwrap();
    let previous = Array::try_from(populated.item(0)).unwrap();
    let current = Array::try_from(populated.item(1)).unwrap();
    assert_ne!(previous, current);
    assert_eq!(previous.item(0), element);
    assert_eq!(current.item(0), element);
    assert_eq!(populated.item(1), populated.item(2));
    let read = Function::try_from(populated.item(3)).unwrap();
    assert_eq!(read.length(), 0);
    assert_eq!(read.call([].to_array()).unwrap(), populated.item(1));

    let empty = Array::try_from(
        call.call([2.0.to_any(), Nullish::Null.to_any()].to_array())
            .unwrap(),
    )
    .unwrap();
    let previous_empty = Array::try_from(empty.item(0)).unwrap();
    let current_empty = Array::try_from(empty.item(1)).unwrap();
    assert!(previous_empty.is_empty());
    assert!(current_empty.is_empty());
    assert_ne!(previous_empty, current_empty);
    assert_eq!(empty.item(1), empty.item(2));
    let held = Function::try_from(empty.item(3)).unwrap();
    assert_eq!(held.call([].to_array()).unwrap(), empty.item(1));

    let next = Array::try_from(
        call.call([2.0.to_any(), Nullish::Null.to_any()].to_array())
            .unwrap(),
    )
    .unwrap();
    assert_ne!(empty.item(1), next.item(1));
    assert_eq!(held.call([].to_array()).unwrap(), empty.item(1));
}

#[test]
fn rest_only_tail_calls_keep_their_public_arity() {
    let call = function(&exports(), "restOnly");
    assert_eq!(call.length(), 0);
    for (n, expected) in [(3.0, "3"), (100_001.0, "100001")] {
        assert_eq!(
            call.call([n.to_any(), 0.0.to_any()].to_array())
                .unwrap()
                .to_json(),
            Ok(expected.into())
        );
    }
}

#[test]
fn extra_arguments_and_spreads_keep_their_selected_failures() {
    let exports = exports();
    let extra = function(&exports, "extraArguments");
    assert_eq!(extra.length(), 2);
    for (n, selected, expected) in [(100_001.0, false, "7"), (0.0, true, "7"), (-1.0, true, "9")] {
        assert_eq!(
            extra
                .call([n.to_any(), selected.to_any()].to_array())
                .unwrap()
                .to_json(),
            Ok(expected.into())
        );
    }
    assert!(
        extra
            .call([1.0.to_any(), true.to_any()].to_array())
            .is_err()
    );

    let spread = function(&exports, "failedSpread");
    assert_eq!(spread.length(), 1);
    assert_eq!(
        spread.call([0.0.to_any()].to_array()).unwrap().to_json(),
        Ok("7".into())
    );
    assert!(spread.call([1.0.to_any()].to_array()).is_err());
}

#[test]
fn normal_payloads_keep_their_sharing_and_opaque_tags() {
    let call = function(&exports(), "normalPayload");
    assert_eq!(call.length(), 3);
    for (n, tail, result_n) in [(3.0, false, 3), (100_001.0, true, 0)] {
        for tag in ["tail", "return", "normal"] {
            let result: Array = call
                .call([n.to_any(), tail.to_any(), string_any(tag)].to_array())
                .unwrap()
                .try_into()
                .unwrap();
            assert_eq!(result.item(0), result.item(1));
            assert_eq!(
                result.item(0).to_json(),
                Ok(format!("[\"{tag}\",[{result_n}]]"))
            );
        }
    }
}

#[test]
fn identical_calls_create_fresh_normal_memo_payloads() {
    let call = function(&exports(), "normalPayload");
    for tail in [false, true] {
        let args = [3.0.to_any(), tail.to_any(), string_any("tail")].to_array();
        let first = Array::try_from(call.call(args.clone()).unwrap()).unwrap();
        let second = Array::try_from(call.call(args).unwrap()).unwrap();
        assert_eq!(first.item(0), first.item(1));
        assert_eq!(second.item(0), second.item(1));
        assert_ne!(first.item(0), second.item(0));
        let first_payload = Array::try_from(first.item(0)).unwrap();
        let second_payload = Array::try_from(second.item(0)).unwrap();
        assert_ne!(first_payload.item(1), second_payload.item(1));
    }
}

#[test]
fn a_non_tail_self_call_still_produces_its_result() {
    let call = function(&exports(), "nonTail");
    assert_eq!(call.length(), 1);
    let result: Any = call.call([3.0.to_any()].to_array()).unwrap();
    assert_eq!(result.to_json(), Ok("3".into()));
}
