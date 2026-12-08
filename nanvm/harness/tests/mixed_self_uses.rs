//! One public function retains tail, ordinary and returned self uses.
//! Closed capture identity is distinct from per-invocation result allocations.

mod mixed_self_uses {
    include!("../gen.fast/mixed_self_uses.rs");
}

use nanvm_lib::{
    common::sized_index::SizedIndex,
    vm::{Any, Array, Function, ToAny, ToArray},
};

fn function() -> Function {
    let call = Function::try_from(mixed_self_uses::module().unwrap()).unwrap();
    assert_eq!(call.length(), 1);
    call
}

fn base_result(value: Any, public: &Function) -> Array {
    let result = Array::try_from(value).unwrap();
    assert_eq!(result.length(), 4);
    assert_eq!(result.item(0), 9.0.to_any());
    assert_eq!(result.item(1), 7.0.to_any());
    assert_eq!(result.item(2).to_json(), Ok("[]".into()));
    assert_eq!(result.item(3), public.clone().to_any());
    result
}

fn ordinary_result(value: Any, public: &Function) -> (Array, Array) {
    let pair = Array::try_from(value).unwrap();
    assert_eq!(pair.length(), 2);
    assert_eq!(pair.item(0), pair.item(1));
    let result = base_result(pair.item(0), public);
    (pair, result)
}

#[test]
fn base_returns_the_public_self_and_stable_closed_captures() {
    let call = function();
    let first = base_result(call.call([0.0.to_any()].to_array()).unwrap(), &call);
    let second = base_result(call.call([0.0.to_any()].to_array()).unwrap(), &call);
    assert_ne!(first, second);
    assert_eq!(first.item(2), second.item(2));
}

#[test]
fn ordinary_self_result_is_shared_once_per_invocation() {
    let call = function();
    let (first_pair, first) = ordinary_result(call.call([1.0.to_any()].to_array()).unwrap(), &call);
    let (second_pair, second) =
        ordinary_result(call.call([1.0.to_any()].to_array()).unwrap(), &call);
    assert_ne!(first_pair, second_pair);
    assert_ne!(first, second);
    assert_eq!(first.item(2), second.item(2));
}

#[test]
fn deep_tail_transitions_keep_ordinary_calls_and_the_original_public_self() {
    let call = function();
    let (deep_pair, deep) =
        ordinary_result(call.call([100_001.0.to_any()].to_array()).unwrap(), &call);
    let (next_pair, next) = ordinary_result(call.call([1.0.to_any()].to_array()).unwrap(), &call);
    let base = base_result(call.call([0.0.to_any()].to_array()).unwrap(), &call);
    assert_ne!(deep_pair, next_pair);
    assert_ne!(deep, next);
    assert_ne!(deep, base);
    assert_ne!(next, base);
    assert_eq!(deep.item(2), next.item(2));
    assert_eq!(deep.item(2), base.item(2));
}
