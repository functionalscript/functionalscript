//! Hand-written support for the generated operator tests.
//!
//! A file of `gen.corpus/` is one program in the native form: it names its
//! VM `A`, which `gen.corpus/mod.rs` fixes where it includes the file.
//! Where its cases reach the runtime it builds its own, pruned to what
//! they use, and one set of literal statics serves the runtime and every
//! case, as in a compiled module. An expected value is built apart from
//! the program, its strings and bigints as copies. A file imports the `nanvm_lib` names it spells;
//! every assertion, and the one value constructor no literal spells, lives
//! here, so the printer in `fjs/nanvm/rust/module.f.js` only has to name
//! them. The re-exports at the top are what a generated file's
//! `use crate::harness::*;` pulls in beside them: the names the file's
//! own frame spells, whichever cases it holds.

pub use nanvm_lib::vm::{Any, IVm, Nullish, ToAny, ToArray};

use nanvm_lib::{
    common::sized_index::SizedIndex,
    vm::{IStaticFunction, Unpacked},
};

/// An `Any` holding the corpus's `() => undefined`, with the text the
/// compiler renders for it: an operator that converts a function reads its
/// text and never its body. A function is a VM's own to construct, so the
/// corpus bounds on `IStaticFunction`, the capability `naive` has.
pub fn function_any<A: IStaticFunction>() -> Any<A> {
    A::static_function(
        |_, _| Ok(Nullish::Undefined.to_any()),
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
fn same<A: IVm>(a: &Any<A>, b: &Any<A>) -> bool {
    match (a.clone().into(), b.clone().into()) {
        (Unpacked::Array(x), Unpacked::Array(y)) => {
            x.length() == y.length() && (0..x.length()).all(|i| same(&x[i], &y[i]))
        }
        (Unpacked::Object(x), Unpacked::Object(y)) => {
            x.length() == y.length()
                && (0..x.length()).all(|i| {
                    let (k, v) = x.property_at(i);
                    y.own_property(&k).is_some_and(|w| same(&v, &w))
                })
        }
        _ => a.same_value(b),
    }
}

/// The scope of a case that nests an operation in an eager position: its
/// temporaries bound inside the closure with their `?`, and the root's own
/// `Result` the closure's answer, handed to `check` whole. A name for the
/// call rather than `(|| …)()`, which clippy calls redundant.
pub fn scope<A: IVm>(f: impl FnOnce() -> Result<Any<A>, Any<A>>) -> Result<Any<A>, Any<A>> {
    f()
}

/// Checks that an operator returned `expected`.
pub fn check<A: IVm>(case: &str, result: Result<Any<A>, Any<A>>, expected: Any<A>) {
    match result {
        Ok(v) => assert!(same(&v, &expected), "{case}: {v:?} is not {expected:?}"),
        Err(e) => panic!("{case}: unexpected throw: {e:?}"),
    }
}

/// Checks that an operator threw.
///
/// The thrown value is engine-specific, so the shared data does not describe
/// it and nothing here asserts on it.
pub fn check_throws<A: IVm>(case: &str, result: Result<Any<A>, Any<A>>) {
    if let Ok(v) = result {
        panic!("{case}: expected a throw, got {v:?}");
    }
}
