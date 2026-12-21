//! The function values the tests of a call need, named for what they do so a
//! test reads as what the callee does — answers its arguments, a constant, or
//! throws — rather than as how a function value is built.

use crate::vm::Function;
use crate::vm::{Any, ToAny, ToArray, throw};

/// The runtime value a call step takes.
pub(crate) fn rt() -> Any {
    crate::vm::runtime()
}

/// An empty arguments array, for a call that takes none.
pub(crate) fn no_args() -> Any {
    [].to_array().to_any()
}

/// A function that answers its arguments, as an array of them.
pub(crate) fn identity() -> Any {
    Function::static_function(|_, args| args.to_array().to_any(), 0, [].to_array(), None).to_any()
}

/// `() => v`, answering its frame's one item.
pub(crate) fn returns(v: Any) -> Any {
    Function::static_function(
        |self_, _| self_.frame().item(0).to_any(),
        0,
        [v].to_array(),
        None,
    )
    .to_any()
}

/// `() => { throw v }`, throwing its frame's one item.
pub(crate) fn throws(v: Any) -> Any {
    Function::static_function(
        |self_, _| throw(self_.frame().item(0).to_any()),
        0,
        [v].to_array(),
        None,
    )
    .to_any()
}
