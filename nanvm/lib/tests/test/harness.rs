//! Hand-written support for the generated operator tests.
//!
//! Each file in `gen.corpus/` is one compiled program.
//! Where its cases reach the runtime it builds its own, pruned to what
//! they use, and one set of literal statics serves the runtime and every
//! case, as in a compiled module. An expected value is built apart from
//! the program, its strings and bigints as copies. A file imports the `nanvm_lib` names it spells;
//! every assertion, and the one value constructor no literal spells, lives
//! here, so the printer in `fjs/nanvm/rust/module.f.js` only has to name
//! them. The re-exports at the top are what a generated file's
//! `use crate::harness::*;` pulls in beside them: the names the file's
//! own frame spells, whichever cases it holds.

pub use nanvm_lib::vm::{Any, Nullish, ToAny, ToArray};

use nanvm_lib::{
    common::sized_index::SizedIndex,
    vm::{Function, Ref, catch_throw},
};

/// An `Any` holding the corpus's `() => undefined`, with the text the
/// compiler renders for it: an operator that converts a function reads its
/// text and never its body.
pub fn function_any() -> Any {
    Function::static_function(
        |_, _| Nullish::Undefined.to_any(),
        0,
        [].to_array(),
        Some("()=>undefined"),
    )
    .to_any()
}

/// The comparison the shared data's expectations are written in, the same
/// as `structurallySame` on the JavaScript side: `Object.is` at every leaf,
/// arrays by their elements, objects by their properties as a set, and
/// functions by identity.
///
/// A leaf is [`Any::same_value`], which is `Object.is`. On an array or an
/// object it is identity, and a method such as `map` answers a fresh array,
/// which no expectation can be the same object as, so containers are walked.
fn same(a: &Any, b: &Any) -> bool {
    match (a.unpack_ref(), b.unpack_ref()) {
        (Ref::Array(x), Ref::Array(y)) => {
            x.length() == y.length()
                && (0..x.length()).all(|i| x.with_item(i, |a| y.with_item(i, |b| same(a, b))))
        }
        (Ref::Object(x), Ref::Object(y)) => {
            x.length() == y.length()
                && (0..x.length()).all(|i| {
                    let (k, v) = x.property_at(i);
                    y.own_property(&k).is_some_and(|w| same(&v, &w))
                })
        }
        _ => a.same_value(b),
    }
}

/// Compare the native `in` with the shared runtime, including the thrown
/// value. Keep both calls lazy so `check_throws` can skip them on abort builds.
pub fn compare_in(
    native: impl FnOnce() -> Any,
    reference: impl FnOnce() -> Any,
) -> impl FnOnce() -> Any {
    || {
        let actual = catch_throw(native);
        assert_eq!(actual, catch_throw(reference));
        actual.unwrap_or_else(Any::throw)
    }
}

/// Checks that an operator returned `expected`.
pub fn check(case: &str, evaluate: impl FnOnce() -> Any, expected: Any) {
    match catch_throw(evaluate) {
        Ok(v) => assert!(same(&v, &expected), "{case}: {v:?} is not {expected:?}"),
        Err(e) => panic!("{case}: unexpected throw: {e:?}"),
    }
}

/// Checks that an operator threw.
///
/// The thrown value is engine-specific, so the shared data does not describe
/// it and nothing here asserts on it. Run these cases only when panics
/// unwind. On aborting targets a throw would terminate the whole suite.
pub fn check_throws(case: &str, evaluate: impl FnOnce() -> Any) {
    if cfg!(panic = "unwind")
        && let Ok(v) = catch_throw(evaluate)
    {
        panic!("{case}: expected a throw, got {v:?}");
    }
}
