//! A compiled fixture against its expectation, generated with it as one
//! program (`gen.expected/`),
//! the comparison of Stage 8 step 2 in
//! `nanvm/lib/todo/callable-function-objects.md`.
//!
//! The expectation is the FunctionalScript interpreter's value for the same
//! source, proved equal to Node's by `fjs/nanvm/corpus`. It has two layers
//! that fail independently, and [`check`] runs both:
//!
//! 1. *The JSON bytes.* The text `Any::to_json` gives the compiled default,
//!    against the bytes the compiler's own JSON writer produced. That path
//!    shares nothing with the Rust literal emitter that spelled the compiled
//!    fixture, and JSON text is ordered, so a wrong property order fails
//!    here.
//! 2. *The content.* The compiled result against the interpreter's value,
//!    which the same module holds beside it: [`same_content`].
//!
//! The two sides are one module, `{ actual, expected }`, because a string or
//! bigint literal is one static per value in a program and two statics of one
//! value compare as different.
//!
//! Neither layer runs the program's logic in Rust; the program reached Rust by
//! compiling its source. The leaves the shared emitter could spell wrongly
//! in both operands at once (`undefined`, `bigint`, `-0`, non-finite
//! numbers) keep a hand-written assertion in `lib.rs`.

use nanvm_lib::vm::String as VmString;
use nanvm_lib::{
    common::sized_index::SizedIndex,
    vm::{Any, Object, Ref, catch_throw, exports},
};

/// A corpus fixture and what it is expected to be, one row of the generated
/// `gen.expected/mod.rs`.
pub struct Case {
    /// The fixture's Rust module name.
    pub name: &'static str,
    /// The `module` holding both sides, over the runtime it carries:
    /// `actual`, the compiled fixture's export object, and `expected`, the
    /// interpreter's value of its default as a graph. A fixture that throws
    /// throws here.
    pub module: nanvm_lib::vm::Module,
    /// The UTF-8 bytes of the default's JSON text, where it has a JSON form.
    pub json: Option<&'static [u8]>,
    /// Whether the fixture is expected to throw while it initializes.
    pub throws: bool,
}

/// Whether two values have the same ordered content, and, where they do
/// not, the first difference found, with the path to it.
///
/// Leaves compare by [`Any::same_value`], which is `Object.is`. Arrays compare by their elements. Objects compare
/// by their [`Object::own_entries`], pairwise and in order, so a duplicated
/// raw slot (an object spread's overwrite) equals the interpreter's
/// normalized object while the right entries in the wrong observable order
/// still fail.
///
/// Sharing is not compared. Two executors may share equal values
/// differently (`spec/todo/value-identity.md`): the interpreter precomputes
/// what a function answers in every call and so answers one array where
/// this VM, running the graph, makes two. `[shared, shared]` and two equal
/// copies are the same content. What this VM itself shares is the business
/// of the tests that run it, `tests/values.rs` among them.
pub fn same_content(actual: &Any, expected: &Any) -> Result<(), String> {
    walk("$", actual, expected)
}

fn walk(path: &str, actual: &Any, expected: &Any) -> Result<(), String> {
    match (actual.unpack_ref(), expected.unpack_ref()) {
        (Ref::Array(a), Ref::Array(e)) => {
            if a.length() != e.length() {
                return Err(format!(
                    "{path}: length {} is not {}",
                    a.length(),
                    e.length()
                ));
            }
            (0..a.length()).try_for_each(|i| {
                a.with_item(i, |av| {
                    e.with_item(i, |ev| walk(&format!("{path}[{i}]"), av, ev))
                })
            })
        }
        (Ref::Object(a), Ref::Object(e)) => {
            let (a, e) = (a.own_entries(), e.own_entries());
            if a.len() != e.len() {
                return Err(format!("{path}: {} entries are not {}", a.len(), e.len()));
            }
            a.zip(e).try_for_each(|((ak, av), (ek, ev))| {
                if ak == ek {
                    walk(&format!("{path}.{ak:?}"), &av, &ev)
                } else {
                    Err(format!("{path}: key {ak:?} is not {ek:?}"))
                }
            })
        }
        _ if actual.same_value(expected) => Ok(()),
        _ => Err(format!("{path}: {actual:?} is not {expected:?}")),
    }
}

/// An own property of an object, `undefined` where it has none: the
/// expectation is the interpreter's `read 'default'`, which answers
/// `undefined` for a module without a default.
fn property<'a>(object: &'a Object, name: &str) -> nanvm_lib::vm::VAny<'a> {
    object
        .own_property(&VmString::from_utf8(name))
        .unwrap_or_else(nanvm_lib::vm::VAny::undefined)
}

/// Runs both layers for one case: `Ok` when the compiled fixture is what its
/// expectation says, or the first difference.
///
/// Whether the fixture throws is the expectation's recorded `THROWS`, not
/// whether its module happens to throw too: a regression in the emitter both
/// share could make both throw. The thrown value, which is engine-specific,
/// is not compared. Observing a throw requires panic unwinding.
pub fn check(case: &Case) -> Result<(), String> {
    match (catch_throw(|| exports(case.module)), case.throws) {
        (Err(_), true) => Ok(()),
        (Err(thrown), false) => Err(format!("threw {thrown:?}, expected a value")),
        (Ok(value), true) => Err(format!("expected a throw, got {value:?}")),
        (Ok(sides), false) => {
            let actual = property(&sides, "actual")
                .try_object()
                .ok_or_else(|| "the fixture answered no export object".to_string())?;
            let actual = property(&actual, "default");
            check_json(case.json, &actual)?;
            same_content(&actual, &property(&sides, "expected"))
        }
    }
}

/// The JSON layer: the actual default's text is the expected bytes, or it has
/// no JSON form because the expectation has none.
fn check_json(json: Option<&[u8]>, actual: &Any) -> Result<(), String> {
    match (json, actual.clone().to_json()) {
        (Some(bytes), Ok(text)) if text.as_bytes() == bytes => Ok(()),
        (Some(bytes), Ok(text)) => Err(format!(
            "JSON {text:?} is not {:?}",
            String::from_utf8_lossy(bytes)
        )),
        (Some(_), Err(e)) => Err(format!("expected JSON, got {e}")),
        (None, Err(_)) => Ok(()),
        (None, Ok(text)) => Err(format!("expected no JSON form, got {text:?}")),
    }
}

#[cfg(test)]
mod tests {
    use nanvm_lib::vm::{Any, String, ToAny, ToArray, ToObject};

    use super::{Case, check, same_content};

    fn array(items: impl IntoIterator<Item = Any>) -> Any {
        items.into_iter().collect::<Vec<_>>().to_array().to_any()
    }

    fn object<const N: usize>(entries: [(&str, Any); N]) -> Any {
        entries
            .map(|(k, v)| (String::from_utf8(k), v))
            .to_object()
            .to_any()
    }

    fn num(x: f64) -> Any {
        x.to_any()
    }

    #[test]
    fn outcomes_follow_the_independent_throw_marker() {
        fn throws() -> Any {
            Any::throw(Any::undefined())
        }
        fn value() -> Any {
            object([
                ("actual", object([("default", Any::undefined())])),
                ("expected", Any::undefined()),
            ])
        }
        fn differs() -> Any {
            object([
                ("actual", object([("default", num(1.0))])),
                ("expected", num(2.0)),
            ])
        }
        fn no_exports() -> Any {
            object([("actual", num(1.0))])
        }
        if cfg!(panic = "unwind") {
            for json in [Some(&b"1"[..]), None] {
                let case = Case {
                    name: "regression",
                    module: throws,
                    throws: false,
                    json,
                };
                assert!(check(&case).is_err());
            }
        }
        let case = Case {
            name: "throw",
            module: value,
            throws: true,
            json: None,
        };
        assert!(check(&case).is_err());
        assert_eq!(
            check(&Case {
                throws: false,
                ..case
            }),
            Ok(())
        );
        #[cfg(panic = "unwind")]
        assert_eq!(
            check(&Case {
                module: throws,
                ..case
            }),
            Ok(())
        );
        assert_eq!(
            check(&Case {
                module: differs,
                throws: false,
                json: Some(b"1"),
                ..case
            }),
            Err("$: 1.0 is not 2.0".into())
        );
        assert_eq!(
            check(&Case {
                module: no_exports,
                throws: false,
                ..case
            }),
            Err("the fixture answered no export object".into())
        );
    }

    /// `[shared, shared]` and two equal copies are the same content, in
    /// either direction: executors may share equal values differently.
    #[test]
    fn sharing_is_not_compared() {
        let shared = object([("x", num(1.0))]);
        let twice = array([shared.clone(), shared]);
        let copies = array([object([("x", num(1.0))]), object([("x", num(1.0))])]);
        assert_eq!(same_content(&twice, &copies), Ok(()));
        assert_eq!(same_content(&copies, &twice), Ok(()));
    }

    /// `NaN` equals itself and `-0` is not `0`: numbers compare by bits.
    #[test]
    fn numbers_compare_by_bits() {
        assert_eq!(same_content(&num(f64::NAN), &num(f64::NAN)), Ok(()));
        assert_eq!(
            same_content(&num(-0.0), &num(0.0)),
            Err("$: -0.0 is not 0.0".into())
        );
    }

    /// Entries compare in order, and a duplicated raw slot is the one entry
    /// an interpreter's normalized object has.
    #[test]
    fn objects_compare_by_observable_entries() {
        let ab = object([("a", num(1.0)), ("b", num(2.0))]);
        let ba = object([("b", num(2.0)), ("a", num(1.0))]);
        assert_eq!(
            same_content(&ab, &ba),
            Err("$: key \"a\" is not \"b\"".into())
        );
        let overwritten = object([("a", num(0.0)), ("b", num(2.0)), ("a", num(1.0))]);
        assert_eq!(same_content(&overwritten, &ab), Ok(()));
        assert_eq!(
            same_content(&ab, &object([("a", num(1.0))])),
            Err("$: 2 entries are not 1".into())
        );
    }

    /// A difference is reported with the path to it, and a container is not a
    /// leaf of the same value.
    #[test]
    fn differences_are_located() {
        let a = array([num(1.0), object([("k", array([num(2.0)]))])]);
        let b = array([num(1.0), object([("k", array([num(3.0)]))])]);
        assert_eq!(
            same_content(&a, &b),
            Err("$[1].\"k\"[0]: 2.0 is not 3.0".into())
        );
        assert_eq!(
            same_content(&array([num(1.0)]), &array([])),
            Err("$: length 1 is not 0".into())
        );
        assert!(same_content(&array([]), &object([])).is_err());
    }
}
