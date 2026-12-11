//! `Number.prototype`'s member functions but `toString`, which every type
//! shares in `method`: the formatters, whose contracts are
//! `vm/string/README.md`'s and whose arithmetic is `vm/number/format.rs`'s.

use super::descriptor::argument;
use super::method::{Method, ToAnyResult, call_typed};
use crate::vm::{Any, Number, ToAny};

/// `Number.prototype`'s.
pub(super) fn number() -> [(&'static str, Method); 3] {
    [
        ("toExponential", |r, a| call_typed(r, a, to_exponential)),
        ("toFixed", |r, a| call_typed(r, a, to_fixed)),
        ("toPrecision", |r, a| call_typed(r, a, to_precision)),
    ]
}

/// A digit count: `ToIntegerOrInfinity` of it, or `None` when `undefined`.
fn digits(v: Any) -> Result<Option<f64>, Any> {
    v.defined().map(Any::to_integer_or_infinity).transpose()
}

/// An `undefined` count is `0`, which `ToIntegerOrInfinity` answers too.
pub(super) fn to_fixed(n: Number, args: &[Any]) -> Result<Any, Any> {
    let f = digits(argument(args, 0))?.unwrap_or(0.0);
    n.to_fixed(f).to_any_result()
}

pub(super) fn to_exponential(n: Number, args: &[Any]) -> Result<Any, Any> {
    let f = digits(argument(args, 0))?;
    n.to_exponential(f).to_any_result()
}

/// An `undefined` precision is `ToString`.
pub(super) fn to_precision(n: Number, args: &[Any]) -> Result<Any, Any> {
    match digits(argument(args, 0))? {
        None => Ok(n.to_any().to_string()?.to_any()),
        Some(p) => n.to_precision(p).to_any_result(),
    }
}
