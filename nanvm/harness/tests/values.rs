//! Compile an interpreted EDAG value through the Rust backend, then observe
//! its ordinary NaNVM callables. The fixture is generated from memo's result
//! by `fjs/nanvm/values`; no source module is reinterpreted by these tests.

mod captures {
    include!("../gen.values/captures.rs");
}

use nanvm_lib::common::sized_index::SizedIndex;
use nanvm_lib::vm::{Array, Function, Object, ToAny, ToArray};

#[test]
fn evaluated_captures_keep_their_values_and_identity() {
    let exports: Object = nanvm_lib::vm::exports(captures::module).unwrap();
    let shared = exports
        .own_property(&nanvm_lib::vm::String::from_utf8("shared"))
        .unwrap();
    assert_eq!(shared.clone().to_json(), Ok("[3]".into()));
    assert_eq!(
        shared,
        exports
            .own_property(&nanvm_lib::vm::String::from_utf8("alias"))
            .unwrap()
    );

    let call = exports
        .own_property(&nanvm_lib::vm::String::from_utf8("call"))
        .unwrap();
    let other = exports
        .own_property(&nanvm_lib::vm::String::from_utf8("other"))
        .unwrap();
    assert_eq!(
        call,
        exports
            .own_property(&nanvm_lib::vm::String::from_utf8("again"))
            .unwrap()
    );
    assert_ne!(call, other);

    for (value, argument) in [(call, 3.0), (other, 4.0)] {
        let function = Function::try_from(value).unwrap();
        assert_eq!(function.length(), 1);
        let first: Array = function
            .call([argument.to_any()].to_array())
            .unwrap()
            .try_into()
            .unwrap();
        let second: Array = function
            .call([argument.to_any()].to_array())
            .unwrap()
            .try_into()
            .unwrap();
        assert_eq!(first.item(0), (argument + 2.0).to_any());
        assert_eq!(second.item(0), (argument + 2.0).to_any());
        assert_ne!(first, second);
        for result in [first, second] {
            assert_eq!(result.item(1), shared);
            assert_eq!(result.item(2), shared);
        }
    }
}

#[test]
fn nested_closures_preserve_captures_through_lazy_results_and_throws() {
    let exports: Object = nanvm_lib::vm::exports(captures::module).unwrap();
    let shared = exports
        .own_property(&nanvm_lib::vm::String::from_utf8("shared"))
        .unwrap();
    let make = Function::try_from(
        exports
            .own_property(&nanvm_lib::vm::String::from_utf8("make"))
            .unwrap(),
    )
    .unwrap();
    assert_eq!(make.length(), 1);
    let create = || Function::try_from(make.call([7.0.to_any()].to_array()).unwrap()).unwrap();
    let read = |function: &Function| -> Array {
        function
            .call([true.to_any()].to_array())
            .unwrap()
            .try_into()
            .unwrap()
    };

    let first = create();
    let second = create();
    assert_ne!(first, second);
    let first_result = read(&first);
    let second_result = read(&second);
    assert_ne!(first_result.item(1), second_result.item(1));

    for (function, before) in [(first, first_result), (second, second_result)] {
        assert_eq!(function.length(), 1);
        let local = before.item(1);
        assert_eq!(local.clone().to_json(), Ok("[7]".into()));
        assert_eq!(before.item(0), shared);
        assert_eq!(before.item(2), local);
        assert_eq!(
            function.call([false.to_any()].to_array()),
            Err(local.clone())
        );

        let after = read(&function);
        assert_ne!(before, after);
        assert_eq!(after.item(0), shared);
        assert_eq!(after.item(1), local);
        assert_eq!(after.item(2), local);
    }
}

/// The module's values are constants, which the writer declares as
/// statics: a second construction answers the same ones.
#[test]
fn each_module_construction_answers_the_same_constants() {
    let first: Object = nanvm_lib::vm::exports(captures::module).unwrap();
    let second: Object = nanvm_lib::vm::exports(captures::module).unwrap();
    assert_eq!(first, second);
    for name in ["shared", "call", "other", "make"] {
        assert_eq!(
            first
                .own_property(&nanvm_lib::vm::String::from_utf8(name))
                .unwrap(),
            second
                .own_property(&nanvm_lib::vm::String::from_utf8(name))
                .unwrap()
        );
    }
}
