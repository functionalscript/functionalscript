//! The MVP walking skeleton (`todo/fjs-nanvm-integration.md`,
//! `nanvm/lib/todo/mvp-roadmap.md`): evaluate a compiled module, select one
//! of its exports, read or call it, and print the result as JSON.
//!
//! `fjs run ./fjs/nanvm/harness/module.f.js` (`npm run gen`) compiles each of
//! `fixtures/*.mjs` into `gen.fixtures/*.rs` through the Rust code
//! generator, named after its Rust module (`function-scope.mjs` becomes
//! `function_scope.rs`), and writes `gen.fixtures/mod.rs` including each module —
//! committed and drift-checked (see `../../../fjs/ci/README.md`) the same way
//! `nanvm/lib/tests/test/gen.corpus/` is. The directory is the list of
//! fixtures: adding one is adding its `.mjs`. [`fixtures`] pulls them in with
//! one `#[path]`: a `gen.` name is never a Rust identifier.

/// The compiled fixtures that `gen.fixtures/mod.rs` includes.
#[path = "../gen.fixtures/mod.rs"]
pub mod fixtures;

/// Each corpus fixture with its expectation, `gen.expected/*.rs`,
/// included by the generated `gen.expected/mod.rs`: one module of the compiled fixture
/// and the value of its default as a graph, its JSON text where it has one,
/// and `CASES` listing them for [`check`].
#[path = "../gen.expected/mod.rs"]
pub mod expected;

mod compare;
pub use compare::{Case, check, same_content};

use core::fmt::{self, Display, Formatter};

use nanvm_lib::vm::{Any, Array, JsonError, Module, exports};

/// What the harness does with the selected export.
pub enum Action {
    /// Its value, as it stands.
    Read,
    /// Its result, called with these arguments: `nanvm-lib` values, built
    /// with the constructors the generated code uses. A JSON or text form
    /// would need a JSON reader, which `nanvm-lib` does not have.
    Call(Array),
}

/// Why a run produced no JSON.
///
/// A module or export can throw an ordinary VM value. Selecting an absent
/// export or trying to call a non-function produces a harness error.
#[derive(Debug, PartialEq)]
pub enum RunError {
    /// The module threw while evaluating, or the called export threw.
    Thrown(Any),
    /// `export` is not an own property of the export object: the name as
    /// the caller passed it. It is the caller's text, never a VM value, so
    /// it compares and prints without a VM.
    NoExport(std::string::String),
    /// `Action::Call` on a value that is not a function: that value.
    NotCallable(Any),
    /// The selected value or call result has no JSON.
    Json(JsonError),
}

impl Display for RunError {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        match self {
            RunError::Thrown(v) => write!(f, "uncaught {v:?}"),
            RunError::NoExport(name) => write!(f, "no export {name:?}"),
            RunError::NotCallable(v) => write!(f, "not callable {v:?}"),
            RunError::Json(e) => Display::fmt(e, f),
        }
    }
}

/// Evaluates a module once, selects one of its exports, reads or calls it,
/// and renders that one value as JSON. Nothing else in the export object is
/// called or serialized.
///
/// `module` is the shape generated modules expose, [`Module`], read
/// through [`exports`]: the object of all exports, or the value the module
/// threw, a module answering anything else refused as a thrown `TypeError`.
///
/// `export` is looked up among the object's own properties by presence,
/// not by value: an export holding `undefined` is found, and reading it
/// then fails as [`JsonError::Undefined`]. `default` is one name among
/// them, with no fallback to it: a module without one answers
/// `NoExport("default")` for it.
///
/// A call on a non-function returns [`RunError::NotCallable`] with the
/// selected value. An exception from a function returns [`RunError::Thrown`].
pub fn run(module: Module, export: &str, action: Action) -> Result<std::string::String, RunError> {
    let value = exports(module)
        .map_err(RunError::Thrown)?
        .own_property(&nanvm_lib::vm::String::from_utf8(export))
        .ok_or_else(|| RunError::NoExport(export.into()))?;
    match action {
        Action::Read => value,
        Action::Call(args) => {
            let Any::Function(function) = value else {
                return Err(RunError::NotCallable(value));
            };
            function.call(args).map_err(RunError::Thrown)?
        }
    }
    .to_json()
    .map_err(RunError::Json)
}

#[cfg(test)]
mod tests {
    use nanvm_lib::vm::{
        Any, Array, Function, JsonError, Module, Nullish, Number, Object, ToAny, ToArray,
    };

    use crate::{
        Action, RunError,
        fixtures::{
            bigint, exports, function, function_text, missing, named, named_imports, number,
            object, rest_function, special_numbers, throw,
        },
        run,
    };

    /// A fixture's export object.
    fn exports_of(module: Module) -> Object {
        nanvm_lib::vm::exports(module).unwrap()
    }

    /// The fixture's default export as JSON text, the way most tests read it.
    ///
    /// The tests stay `#[test]`s rather than rows of one table: a failing
    /// one then fails alone, under its own name, while the rest still run,
    /// and the doc comment saying what it proves stays on it.
    fn read_default(module: Module) -> Result<std::string::String, RunError> {
        run(module, "default", Action::Read)
    }

    /// The fixture's default export as a value, for a test that checks what
    /// JSON cannot hold.
    fn default_export(module: Module) -> Any {
        exports_of(module)
            .to_any()
            .dot(nanvm_lib::vm::String::from_utf8("default").into())
            .end()
            .unwrap()
    }

    /// The whole export object, not only `default`: the corpus compares the
    /// default alone (named exports are decision 3 of Stage 8, not yet
    /// compared), so an extra or missing export would pass there.
    #[test]
    fn module_result_contains_exports() {
        assert_eq!(
            exports_of(number::module).to_any().to_json(),
            Ok(r#"{"default":42}"#.into())
        );
        assert_eq!(
            exports_of(object::module).to_any().to_json(),
            Ok(r#"{"default":{"a":1,"b":"two"}}"#.into())
        );
    }

    /// Every corpus fixture against its generated expectation, both layers
    /// (see [`crate::check`]). One test over the whole list, since a new
    /// fixture is a new row and not a new test; every difference is reported,
    /// not the first alone.
    #[test]
    fn corpus_matches_expectations() {
        let failures: Vec<_> = crate::expected::CASES
            .iter()
            .filter_map(|case| {
                crate::check(case)
                    .err()
                    .map(|e| format!("{}: {e}", case.name))
            })
            .collect();
        assert!(failures.is_empty(), "{}", failures.join("\n"));
    }

    /// A module written by hand in the shape the generator prints, throwing
    /// a value of the test's choosing.
    fn throwing() -> Result<Any, Any> {
        Err(nanvm_lib::vm::String::from_utf8("boom").into())
    }

    #[test]
    fn thrown_value_is_reported_not_panicked() {
        let error = read_default(throwing).unwrap_err();
        assert!(
            matches!(&error, RunError::Thrown(v) if *v == nanvm_lib::vm::String::from_utf8("boom").into())
        );
        assert_eq!(error.to_string(), "uncaught \"boom\"");
    }

    /// A module written by hand answering what no compiled module does: a
    /// value that is not the export object.
    fn not_an_object() -> Result<Any, Any> {
        Ok(Number::from(42.0).to_any())
    }

    /// A broken module is refused, not reported as a value with no JSON.
    #[test]
    fn non_object_module_is_refused() {
        let error = read_default(not_an_object).unwrap_err();
        assert!(matches!(
            &error,
            RunError::Thrown(v) if *v == nanvm_lib::vm::String::from_utf8("TypeError: a compiled module answers its export object").into()
        ));
    }

    /// The language's own `throw`: a function whose block body ends in the
    /// statement fails with the value when called, and the module, calling
    /// it at load, answers that value — `7`, the argument it threw.
    #[test]
    fn compiled_throw_statement_is_reported() {
        assert_eq!(
            read_default(throw::module),
            Err(RunError::Thrown(Number::from(7.0).to_any()))
        );
    }

    /// A function as the default export, called rather than read: with no
    /// arguments, and with a rest parameter that gathers what it is given.
    #[test]
    fn function_exports() {
        assert_eq!(
            run(function::module, "default", Action::Call(Array::default())),
            Ok("42".into())
        );
        let args = [1.0.to_any(), 2.0.to_any()].to_array();
        assert_eq!(
            run(rest_function::module, "default", Action::Call(args)),
            Ok("[1,2]".into())
        );
    }

    /// An undefined body still produces an ordinary callable, with its own
    /// identity and source text, including when constructed inside a call.
    #[test]
    fn undefined_function_exports() {
        let exports = exports_of(function::module);
        let noop = exports
            .own_property(&nanvm_lib::vm::String::from_utf8("noop"))
            .unwrap();
        assert_eq!(
            noop,
            exports
                .own_property(&nanvm_lib::vm::String::from_utf8("repeated"))
                .unwrap()
        );
        assert_ne!(
            noop,
            exports
                .own_property(&nanvm_lib::vm::String::from_utf8("other"))
                .unwrap()
        );
        let make = Function::try_from(
            exports
                .own_property(&nanvm_lib::vm::String::from_utf8("make"))
                .unwrap(),
        )
        .unwrap();
        let first = make.call(Array::default()).unwrap();
        let second = make.call(Array::default()).unwrap();
        assert_ne!(first, second);
        for value in [noop, first, second] {
            assert_eq!(
                value.clone().to_string(),
                Ok(nanvm_lib::vm::String::from_utf8("()=>undefined"))
            );
            let callable = Function::try_from(value).unwrap();
            assert_eq!(callable.length(), 0);
            assert_eq!(
                callable.call(Array::default()),
                Ok(Nullish::Undefined.to_any())
            );
        }
    }

    /// A function's text is the FunctionalScript writer's: converted where
    /// it is made, returned from a call with its capture named by its slot,
    /// and exported, read as a value and converted by the host, and as a
    /// property key, which names the field its text does — the `entry`
    /// helper's value, `7`, and `undefined` where no field has it. Two
    /// functions with one text stay two identities.
    #[test]
    fn function_texts() {
        assert_eq!(
            read_default(function_text::module),
            Ok(r#"["()=>1","()=>1!","()=>1|2","(...$1)=>$0[0]+$1[0]","(...$0)=>(...$1)=>$0[0]+$1[0]",true,false,7,8,false,false]"#.into())
        );
        let exports = exports_of(function_text::module);
        let inc = exports
            .own_property(&nanvm_lib::vm::String::from_utf8("inc"))
            .unwrap();
        assert_eq!(
            inc.to_string(),
            Ok(nanvm_lib::vm::String::from_utf8("(...$1)=>$0[0]+$1[0]"))
        );
    }

    /// A read past the arguments supplied answers `undefined`, which has no
    /// JSON, so the value is checked as it is.
    #[test]
    fn missing_argument() {
        assert_eq!(default_export(missing::module), Nullish::Undefined.to_any());
    }

    #[test]
    fn named_exports() {
        assert_eq!(
            exports_of(named::module).to_any().to_json(),
            Ok(r#"{"a":[5],"default":[5],"z":[5]}"#.into())
        );
        assert_eq!(read_default(named::module), Ok("[5]".into()));
    }

    /// The MVP acceptance example (`todo/fjs-nanvm-integration.md`): a
    /// module calls a function it imports by name, and the harness selects
    /// its `main` and calls it with no arguments. Its identity checks are the
    /// default the corpus compares.
    #[test]
    fn named_imports_and_captures() {
        let select = |name, action| run(named_imports::module, name, action);
        assert_eq!(
            select("main", Action::Call(Array::default())),
            Ok("42".into())
        );
    }

    /// `exports.mjs` against each outcome `run` tells apart. Evaluating the
    /// module succeeds although `fails` throws when called: loading a module
    /// calls none of its exports.
    #[test]
    fn export_selection() {
        let run = |name, action| run(exports::module, name, action);
        // A value, and a call with supplied arguments.
        assert_eq!(run("answer", Action::Read), Ok("[42]".into()));
        let args = [20.0.to_any(), 22.0.to_any()].to_array();
        assert_eq!(run("add", Action::Call(args)), Ok("42".into()));
        // Absent versus a present `undefined`, which then has no JSON.
        assert_eq!(
            run("missing", Action::Read),
            Err(RunError::NoExport("missing".into()))
        );
        assert_eq!(
            run("nothing", Action::Read),
            Err(RunError::Json(JsonError::Undefined))
        );
        // A named-only module has no `default` to fall back on.
        assert_eq!(
            run("default", Action::Read),
            Err(RunError::NoExport("default".into()))
        );
        // Calling a value that is not a function reports that value; a call
        // that throws reports the throw.
        assert!(matches!(
            run("answer", Action::Call(Array::default())),
            Err(RunError::NotCallable(v)) if v.clone().to_json() == Ok("[42]".into())
        ));
        assert!(matches!(
            run("fails", Action::Call(Array::default())),
            Err(RunError::Thrown(_))
        ));
        // Reading a function does not call it: read, `fails` is the
        // function JSON refuses, not the throw a call gives.
        assert_eq!(
            run("fails", Action::Read),
            Err(RunError::Json(JsonError::Function))
        );
        assert_eq!(
            run("add", Action::Read),
            Err(RunError::Json(JsonError::Function))
        );
    }

    /// Selection from a default-only and from a mixed module: `default` is
    /// one name among the exports, found only where the module has it, and
    /// beside it a mixed module's other exports are found too.
    #[test]
    fn default_is_one_export() {
        assert_eq!(
            run(number::module, "default", Action::Read),
            Ok("42".into())
        );
        assert_eq!(
            run(number::module, "z", Action::Read),
            Err(RunError::NoExport("z".into()))
        );
        assert_eq!(
            run(named::module, "default", Action::Read),
            Ok("[5]".into())
        );
        assert_eq!(run(named::module, "z", Action::Read), Ok("[5]".into()));
    }

    /// Each failure prints as what it is.
    #[test]
    fn run_error_display() {
        let display = |name, action| run(exports::module, name, action).unwrap_err().to_string();
        assert_eq!(display("main", Action::Read), r#"no export "main""#);
        assert_eq!(
            display("answer", Action::Call(Array::default())),
            "not callable [42.0]"
        );
        assert_eq!(
            display("nothing", Action::Read),
            "`undefined` has no JSON representation"
        );
    }

    /// A bigint literal at and past the end of `i64`, read back as the decimal
    /// text JavaScript gives each (JSON cannot hold a bigint).
    #[test]
    fn bigint_literals() {
        let list = default_export(bigint::module);
        let expected = [
            "9223372036854775807",
            "-9223372036854775808",
            "9223372036854775808",
            "-9223372036854775809",
            "295147905179352825855",
            "123456789012345678901234567890",
        ];
        for (i, text) in expected.into_iter().enumerate() {
            let item = Any::dot(list.clone(), Number::from(i as f64).to_any())
                .end()
                .unwrap();
            assert_eq!(
                item.to_string().unwrap(),
                nanvm_lib::vm::String::from_utf8(text)
            );
        }
    }

    /// The numbers JSON cannot spell, asserted against Rust's own constants:
    /// the generated layers share an emitter that could spell one wrongly in
    /// both operands.
    #[test]
    fn special_numbers() {
        let list = default_export(special_numbers::module);
        let number = |i: usize| match Any::dot(list.clone(), Number::from(i as f64).to_any())
            .end()
            .unwrap()
        {
            Any::Number(n) => f64::from(n),
            _ => panic!("item {i} is not a number"),
        };
        assert_eq!(number(0).to_bits(), (-0.0_f64).to_bits());
        assert!(number(1).is_nan());
        assert_eq!(number(2), f64::INFINITY);
        assert_eq!(number(3), f64::NEG_INFINITY);
    }
}
