//! A VM throw unwinds to the host. The panic payload must be `Send`, but
//! NaNVM values can contain `Rc`s. Keep the value on this thread and unwind
//! with a private marker so a Rust bug cannot pass for a language throw.

use std::{
    cell::Cell,
    panic::{AssertUnwindSafe, catch_unwind, resume_unwind},
};

use super::Any;

struct Thrown;

enum Handler {
    Uncaught,
    Catch,
    Thrown(Any),
    #[cfg(all(target_arch = "wasm32", panic = "abort"))]
    Trap(fn(Any) -> !),
}

thread_local! {
    static HANDLER: Cell<Handler> = const { Cell::new(Handler::Uncaught) };
}

/// Let an aborting Wasm module record language throws before trapping.
/// This replaces the handler on this thread. Rust panics bypass it.
#[cfg(all(target_arch = "wasm32", panic = "abort"))]
pub fn install_throw_handler(handler: fn(Any) -> !) {
    HANDLER.set(Handler::Trap(handler));
}

/// Throw a language value. Outside a matching [host boundary](catch_throw)
/// the panic reports the uncaught value.
#[cold]
#[track_caller]
pub(crate) fn throw(value: Any) -> ! {
    match HANDLER.replace(Handler::Uncaught) {
        Handler::Catch => {
            HANDLER.set(Handler::Thrown(value));
            resume_unwind(Box::new(Thrown))
        }
        #[cfg(all(target_arch = "wasm32", panic = "abort"))]
        Handler::Trap(handler) => {
            HANDLER.set(Handler::Trap(handler));
            handler(value)
        }
        _ => panic!("uncaught {value:?}"),
    }
}

impl Any {
    /// A throw in a compiled expression has the same Rust type as its
    /// other arm, even when the expression is nested in an operator.
    #[cold]
    #[track_caller]
    pub fn throw(self) -> Self {
        throw(self)
    }
}

/// Run a VM computation at a host boundary, preserving the original thrown
/// value, including object identity. Other Rust panics continue unwinding.
/// As with `catch_unwind`, a build with `panic = "abort"` cannot recover.
pub fn catch_throw<T>(f: impl FnOnce() -> T) -> Result<T, Any> {
    if cfg!(panic = "abort") {
        return Ok(f());
    }
    let outer = HANDLER.replace(Handler::Catch);
    let result = catch_unwind(AssertUnwindSafe(f));
    let handler = HANDLER.replace(outer);
    match result {
        Ok(v) => Ok(v),
        Err(payload) => {
            if payload.is::<Thrown>()
                && let Handler::Thrown(value) = handler
            {
                return Err(value);
            }
            resume_unwind(payload)
        }
    }
}

#[cfg(all(test, panic = "unwind"))]
mod tests {
    use super::*;
    use crate::vm::{ToAny, ToArray};

    #[test]
    fn nested_handlers_keep_the_original_values() {
        let array = [].to_array().to_any();
        let result = catch_throw(|| {
            assert_eq!(catch_throw::<()>(|| throw(array.clone())), Err(array));
            throw(Any::undefined())
        });
        assert_eq!(result, Err::<(), _>(Any::undefined()));
    }

    #[test]
    #[should_panic(expected = "host bug")]
    fn rust_panics_pass_through() {
        let _ = catch_throw::<()>(|| panic!("host bug"));
    }

    #[test]
    #[should_panic(expected = "RangeError: Division by zero")]
    fn uncaught_throw_reports_the_value() {
        use crate::vm::unstable::bigint_any;
        let _ = bigint_any(1) / bigint_any(0);
    }
}
