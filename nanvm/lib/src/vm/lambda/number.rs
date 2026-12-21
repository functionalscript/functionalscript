//! `Number.prototype`'s member functions but `toString`, which every type
//! shares in `method`: the formatters, whose contracts are
//! `vm/string/README.md`'s and whose arithmetic is `vm/number/format.rs`'s.

use super::descriptor::argument;
use super::method::Named;
use crate::vm::{Any, Number, ToAny, Values, known_strings};

fn call_typed(
    receiver: crate::vm::ViewAny<'_>,
    args: Values<'_>,
    method: fn(Number, Values<'_>) -> Any,
) -> Any {
    let crate::vm::Ref::Number(n) = receiver.unpack_ref() else {
        unreachable!("number method")
    };
    method(n, args)
}

/// `Number.prototype`'s.
pub(super) fn number() -> [Named; 3] {
    [
        (&known_strings::TO_EXPONENTIAL, |r, a| {
            call_typed(r, a, to_exponential)
        }),
        (&known_strings::TO_FIXED, |r, a| call_typed(r, a, to_fixed)),
        (&known_strings::TO_PRECISION, |r, a| {
            call_typed(r, a, to_precision)
        }),
    ]
}

/// A digit count: `ToIntegerOrInfinity` of it, or `None` when `undefined`.
fn digits(v: crate::vm::VAny<'_>) -> Option<f64> {
    v.defined().map(crate::vm::VAny::to_integer_or_infinity)
}

/// An `undefined` count is `0`, which `ToIntegerOrInfinity` answers too.
pub(super) fn to_fixed(n: Number, args: Values<'_>) -> Any {
    let f = digits(argument(args, 0)).unwrap_or(0.0);
    n.to_fixed(f).to_any()
}

pub(super) fn to_exponential(n: Number, args: Values<'_>) -> Any {
    let f = digits(argument(args, 0));
    n.to_exponential(f).to_any()
}

/// An `undefined` precision is `ToString`.
pub(super) fn to_precision(n: Number, args: Values<'_>) -> Any {
    match digits(argument(args, 0)) {
        None => n.to_any().to_string().to_any(),
        Some(p) => n.to_precision(p).to_any(),
    }
}
