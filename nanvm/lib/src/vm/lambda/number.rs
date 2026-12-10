//! `Number.prototype`'s member functions but `toString`, which every type
//! shares in `method`: the formatters, whose contracts are
//! `vm/string/README.md`'s and whose arithmetic is `vm/number/format.rs`'s.

use super::method::{Method, ToAnyResult};
use crate::vm::{Any, Array, Number, ToAny};

/// `Number.prototype`'s.
pub(super) fn number() -> [(&'static str, Method); 3] {
    [
        ("toExponential", to_exponential),
        ("toFixed", to_fixed),
        ("toPrecision", to_precision),
    ]
}

/// A digit count: `ToIntegerOrInfinity` of it, or `None` when `undefined`.
fn digits(v: Any) -> Result<Option<f64>, Any> {
    v.defined().map(Any::to_integer_or_infinity).transpose()
}

/// An `undefined` count is `0`, which `ToIntegerOrInfinity` answers too.
pub(super) fn to_fixed(n: Any, args: Array) -> Result<Any, Any> {
    let x = Number::try_from(n)?;
    let f = digits(args.argument(0))?.unwrap_or(0.0);
    x.to_fixed(f).to_any_result()
}

pub(super) fn to_exponential(n: Any, args: Array) -> Result<Any, Any> {
    let x = Number::try_from(n)?;
    let f = digits(args.argument(0))?;
    x.to_exponential(f).to_any_result()
}

/// An `undefined` precision is `ToString`.
pub(super) fn to_precision(n: Any, args: Array) -> Result<Any, Any> {
    let x = Number::try_from(n)?;
    match digits(args.argument(0))? {
        None => Ok(x.to_any().to_string()?.to_any()),
        Some(p) => x.to_precision(p).to_any_result(),
    }
}
