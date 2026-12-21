//! What the fixture tests share: a fixture module exports its cases by name,
//! and each case is an object whose `run` makes the program for a host to
//! perform and whose `expected` is what that program answers.

use nanvm_effects_node::{Native, decode_result, run};
use nanvm_lib::vm::{Any, Array, Function, Object, String as VmString};
use std::io::{Read, Write};

pub fn member(object: &Object, name: &str) -> Any {
    object
        .own_property(&VmString::from_utf8(name))
        .unwrap()
        .to_any()
}

/// The names of the module's exports, which are the cases.
pub fn names(exports: &Object) -> Vec<String> {
    exports.own_entries().keys().map(Into::into).collect()
}

/// Calls `case`'s `run` with `arguments` and performs the program on `host`:
/// it must finish `ok` and answer what `case` expects.
pub fn perform_case<R: Read, O: Write, E: Write>(
    name: &str,
    case: &Object,
    arguments: Array,
    host: &mut Native<R, O, E>,
) {
    let effect = Function::try_from(member(case, "run"))
        .unwrap()
        .call(arguments);
    let result = run(effect, |command, payload| host.perform(command, payload))
        .unwrap_or_else(|thrown| panic!("{name} threw {thrown:?}"));
    let Ok(answers) = decode_result(result).unwrap() else {
        panic!("{name} did not finish ok")
    };
    assert_eq!(
        answers.to_json().unwrap(),
        member(case, "expected").to_json().unwrap(),
        "{name}"
    );
}
