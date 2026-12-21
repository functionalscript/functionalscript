//! The native runner of effects: the Rust twin
//! of the loop in `fjs/effects/module.mjs`, over `nanvm-lib`'s own values.
//!
//! An effect is what `fjs/effects` builds, and the program's own VM values stay
//! as they are: a `Pure`, a function that takes nothing and answers a `Result`,
//! or a `Do`, an object with the `command` to perform, its `payload` and the
//! `continuation` that takes the answer to the next effect. There is no native
//! copy of any of it: the loop reads three properties, calls two kinds of
//! function and hands values on, so identity survives. Only a [`Native`] host,
//! the `perform` over `std`, reads a request out of VM values, and writes its
//! answer back.
//!
//! `nanvm-effects-node` depends on `nanvm-lib`, never the reverse.

mod codec;
mod common;
mod files;
mod inflate;
mod native;
mod resolve;
#[cfg(all(any(test, feature = "test-support"), not(target_family = "wasm")))]
mod scratch;

pub use files::{Dirent, IoError, MAX_FILE_SIZE_BYTES, normalize};
pub use native::Native;
pub use resolve::{FileModule, resolve_file_module};

/// The `test-support` feature: what this crate's tests build their fixtures
/// with, for the harness's tests to build theirs the same way.
#[cfg(feature = "test-support")]
pub use codec::decode_result;
#[cfg(all(feature = "test-support", not(target_family = "wasm")))]
pub use scratch::Scratch;

use nanvm_lib::vm::{Any, Ref, String, ToAny, ToArray, catch_throw};

/// Performs `effect` to its result.
///
/// A `Pure` is called with no arguments and answers its complete FJS `Result`,
/// `['ok', v]` or `['error', e]`, unchanged. A `Do` is handed to `perform`, as
/// its `command` and `payload`, and the complete answer, an `error` included,
/// goes to its `continuation`, which gives the next effect. `perform` is the
/// synchronous boundary where an operation happens; what it does is not the
/// loop's.
///
/// This host boundary returns the error from an operation or, with panic
/// unwinding, the value thrown by a VM call. A throw on an aborting target
/// terminates the program.
///
/// The loop is a loop: one effect after another takes no more stack than one.
pub fn run(
    mut effect: Any,
    mut perform: impl FnMut(Any, Any) -> Result<Any, Any>,
) -> Result<Any, Any> {
    catch_throw(|| {
        loop {
            if let Ref::Function(function) = effect.unpack_ref() {
                return Ok(function.call_slice(&[]));
            }
            let read = |name| effect.view().dot_key(String::from_utf8(name).into()).end();
            let command = read("command");
            let payload = read("payload");
            let continuation = read("continuation");
            let answer = perform(command, payload)?;
            effect = continuation.view().call([answer].to_array().to_any());
        }
    })?
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::codec::{decode_result, encode_object, encode_tuple};
    use nanvm_lib::vm::{
        Function, Nullish, Number, StaticCode, Values, ViewFunction,
        unstable::{f64_any, string_any},
    };

    /// A function value that runs `code` with the `frame` it is given.
    fn function<const N: usize>(code: StaticCode, frame: [Any; N]) -> Any {
        Function::static_function(code, 0, frame.to_array(), None).to_any()
    }

    /// A `Pure` answering `r`, the very value, from its frame.
    fn pure(r: Any) -> Any {
        function(|self_, _| self_.frame().item(0).to_any(), [r])
    }

    /// A `Do` of `command`, `payload` and `continuation`.
    fn node(command: &str, payload: Any, continuation: Any) -> Any {
        encode_object([
            Some(("command", string_any(command))),
            Some(("payload", payload)),
            Some(("continuation", continuation)),
        ])
    }

    fn empty() -> Any {
        [].to_array().to_any()
    }

    /// A boundary that answers every command `['ok', undefined]`.
    fn answers_ok(_: Any, _: Any) -> Result<Any, Any> {
        Ok(encode_tuple("ok", Nullish::Undefined.to_any()))
    }

    /// A continuation that ends the run with `['ok', the answer it was given]`.
    fn ends_with_the_answer() -> Any {
        function(
            |_, args| pure(encode_tuple("ok", args.item(0).to_any())),
            [],
        )
    }

    /// A `Pure` ends the run with its complete `Result`, an `error` too, as
    /// the very value it answered.
    #[test]
    fn a_pure_effect_is_its_result() {
        let ok = encode_tuple("ok", f64_any(0x4014_0000_0000_0000));
        assert_eq!(run(pure(ok.clone()), answers_ok), Ok(ok));
        let error = encode_tuple("error", string_any("no"));
        assert_eq!(run(pure(error.clone()), answers_ok), Ok(error));
    }

    /// A `Do` is handed to the boundary, and what the boundary answers goes to
    /// its continuation, which gives the next effect.
    #[test]
    fn commands_run_in_order_through_their_continuations() {
        let last = node("c", empty(), ends_with_the_answer());
        let next = function(|self_, _| self_.frame().item(0).to_any(), [last]);
        let middle = node("b", empty(), next);
        let next = function(|self_, _| self_.frame().item(0).to_any(), [middle]);
        let first = node("a", empty(), next);
        let mut seen = Vec::new();
        let done = run(first, |command, _| {
            seen.push(command);
            Ok(encode_tuple("ok", Number::from(seen.len() as f64).to_any()))
        })
        .unwrap();
        assert_eq!(seen, [string_any("a"), string_any("b"), string_any("c")]);
        // The last answer is the third one, a `['ok', 3]`, inside the `['ok', _]`.
        let answer = decode_result(done).unwrap().unwrap();
        let value = decode_result(answer).unwrap().unwrap();
        assert_eq!(
            f64::from(Number::try_from(value).unwrap()),
            f64::from_bits(0x1) * 0.0 + 3.0_f64.min(3.0)
        );
    }

    /// An operation that fails answers an `error`, which is an answer: the
    /// continuation receives the complete value, the very one, and goes on.
    #[test]
    fn an_operation_error_reaches_the_continuation_whole() {
        let error = encode_tuple("error", string_any("ENOENT"));
        let effect = node("readFile", empty(), ends_with_the_answer());
        let answer = error.clone();
        let done = run(effect, move |_, _| Ok(answer.clone())).unwrap();
        assert_eq!(decode_result(done).unwrap(), Ok(error));
    }

    /// The loop is told neither the command nor the payload by a copy: the
    /// boundary receives the very values the program built, and a function the
    /// program returns is the function it returned.
    #[test]
    fn values_keep_their_identity() {
        let payload = empty();
        let kept = payload.clone();
        let callable = function(|_, _| f64_any(0), []);
        let returned = callable.clone();
        let continuation = function(
            |self_, _| pure(encode_tuple("ok", self_.frame().item(0).to_any())),
            [returned],
        );
        let mut got = None;
        let done = run(node("x", payload, continuation), |_, p| {
            got = Some(p);
            Ok(encode_tuple("ok", Nullish::Undefined.to_any()))
        })
        .unwrap();
        assert_eq!(got, Some(kept));
        let value = decode_result(done).unwrap().unwrap();
        assert_eq!(value, callable);
        assert!(Function::try_from(value).is_ok());
    }

    #[test]
    fn a_boundary_error_ends_the_run() {
        let from_boundary = node("x", empty(), ends_with_the_answer());
        assert_eq!(
            run(from_boundary, |_, _| Err(string_any("refused"))),
            Err(string_any("refused"))
        );
    }

    /// A throw from a pure effect or its continuation ends the run.
    #[test]
    #[cfg(panic = "unwind")]
    fn language_throws_propagate() {
        let thrower: StaticCode = |_, _| Any::throw(string_any("boom"));
        assert_eq!(
            run(function(thrower, []), answers_ok),
            Err(string_any("boom"))
        );
        let in_continuation = node("x", empty(), function(thrower, []));
        assert_eq!(run(in_continuation, answers_ok), Err(string_any("boom")));
        let no_continuation = node("x", empty(), f64_any(0));
        assert!(run(no_continuation, answers_ok).is_err());
    }

    /// One effect after another takes no more stack than one: a hundred thousand
    /// commands, each reached through its predecessor's continuation, on a
    /// thread whose stack would not hold a recursion of that depth.
    #[test]
    fn a_long_sequence_does_not_grow_the_stack() {
        const TICKS: u64 = 100_000;
        /// The continuation after a command with `n` more to go, `n` being the
        /// frame's one number: the next command, or the end.
        fn countdown(self_: ViewFunction<'_>, _: Values<'_>) -> Any {
            let n = f64::from(Number::try_from(self_.frame().item(0).to_any()).unwrap());
            if n == 0.0 {
                return pure(encode_tuple("ok", Nullish::Null.to_any()));
            }
            let next = function(countdown, [Number::from(n - 1.0).to_any()]);
            node("tick", empty(), next)
        }
        // What leaves the thread is plain data: the VM's values are not `Send`.
        let work = || {
            let mut ticks = 0u64;
            let done = run(
                node(
                    "tick",
                    empty(),
                    function(countdown, [Number::from((TICKS - 1) as f64).to_any()]),
                ),
                |_, _| {
                    ticks += 1;
                    Ok(encode_tuple("ok", Nullish::Undefined.to_any()))
                },
            );
            let ended = done.is_ok_and(|r| decode_result(r).unwrap().is_ok());
            (ended, ticks)
        };
        #[cfg(not(target_family = "wasm"))]
        let (ended, ticks) = std::thread::Builder::new()
            .stack_size(256 * 1_024)
            .spawn(work)
            .unwrap()
            .join()
            .unwrap();
        #[cfg(target_family = "wasm")]
        let (ended, ticks) = work();
        assert!(ended);
        assert_eq!(ticks, TICKS);
    }
}
