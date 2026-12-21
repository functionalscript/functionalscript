use crate::vm::Ref;
use core::cmp::Ordering;

use crate::vm::{
    Any, ToAny, ViewAny, error, numeric::partial_cmp_bigint_number,
    string_numeric_literal::string_to_bigint,
};

impl Any {
    pub fn lt(self, rhs: Self) -> Self {
        self.view().lt(rhs.view())
    }
    pub fn gt(self, rhs: Self) -> Self {
        self.view().gt(rhs.view())
    }
    pub fn le(self, rhs: Self) -> Self {
        self.view().le(rhs.view())
    }
    pub fn ge(self, rhs: Self) -> Self {
        self.view().ge(rhs.view())
    }
}

impl ViewAny<'_> {
    /// `<`. Throws where `ToPrimitive` does, and where the text of a function
    /// without text would be compared (`error::function_text`).
    pub fn lt(self, rhs: Self) -> Any {
        matches!(compare(self, rhs), Some(Ordering::Less)).to_any()
    }

    /// `>`.
    pub fn gt(self, rhs: Self) -> Any {
        matches!(compare(self, rhs), Some(Ordering::Greater)).to_any()
    }

    /// `<=`. Not `!(x > y)`: a `NaN` anywhere gives `false`.
    pub fn le(self, rhs: Self) -> Any {
        matches!(compare(self, rhs), Some(Ordering::Less | Ordering::Equal)).to_any()
    }

    /// `>=`. Not `!(x < y)`: a `NaN` anywhere gives `false`.
    pub fn ge(self, rhs: Self) -> Any {
        matches!(
            compare(self, rhs),
            Some(Ordering::Greater | Ordering::Equal)
        )
        .to_any()
    }
}

/// <https://tc39.es/ecma262/#sec-islessthan>, answered as the order of `x`
/// relative to `y`, so `>` and `<=` read it rather than ask `<` of swapped
/// operands. `None` is the spec's `undefined` — comparisons that involve
/// `NaN`, directly or via a string that fails `StringToBigInt` against a
/// `BigInt` — which every operator answers `false`.
///
/// Both operands' `ToPrimitive` run left first, the spec's `LeftFirst` flag.
/// The order is observable, since an object's own `valueOf` or `toString` may
/// throw: `a > b` with both throwing throws `a`'s.
fn compare(x: ViewAny<'_>, y: ViewAny<'_>) -> Option<Ordering> {
    // Two strings already have their final comparison type.
    if let (Ref::String(a), Ref::String(b)) = (x.unpack_ref(), y.unpack_ref()) {
        return Some(a.cmp(b));
    }
    let left = x.primitive();
    let right = y.primitive();
    let (a, b) = match (left.as_deref(), right.as_deref()) {
        (Some(a), Some(b)) => (a.view(), b.view()),
        // Unavailable function text would be NaN against a numeric
        // operand. Only a comparison of two strings needs the text.
        (Some(v), None) | (None, Some(v)) if v.typed_ref::<crate::vm::String>().is_none() => {
            return None;
        }
        _ => crate::vm::throw(error::function_text()),
    };
    match (a.unpack_ref(), b.unpack_ref()) {
        (Ref::String(x), Ref::String(y)) => Some(x.cmp(y)),
        (Ref::BigInt(x), Ref::String(y)) => {
            string_to_bigint(&std::string::String::from(y)).map(|y| x.cmp(&y))
        }
        (Ref::String(x), Ref::BigInt(y)) => {
            string_to_bigint(&std::string::String::from(x)).map(|x| x.cmp(y))
        }
        (Ref::BigInt(x), Ref::BigInt(y)) => Some(x.cmp(y)),
        (Ref::BigInt(x), _) => partial_cmp_bigint_number(x, b.to_number()),
        (_, Ref::BigInt(y)) => partial_cmp_bigint_number(y, a.to_number()).map(Ordering::reverse),
        _ => a.to_number().partial_cmp(&b.to_number()),
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, BigInt, String, ToAny};

    fn n(v: f64) -> Any {
        v.to_any()
    }

    fn big(v: i64) -> Any {
        Into::<BigInt>::into(v).to_any()
    }

    fn bool_of(r: Any) -> bool {
        bool::try_from(r).unwrap()
    }

    #[test]
    fn number_lt_number() {
        assert!(bool_of(n(1.0).lt(n(2.0))));
        assert!(!bool_of(n(2.0).lt(n(1.0))));
    }

    #[test]
    fn nan_is_never_less() {
        assert!(!bool_of(n(f64::NAN).lt(n(1.0))));
        assert!(!bool_of(n(1.0).lt(n(f64::NAN))));
        assert!(!bool_of(n(f64::NAN).le(n(1.0))));
        assert!(!bool_of(n(1.0).le(n(f64::NAN))));
    }

    #[test]
    fn nan_is_never_greater() {
        assert!(!bool_of(n(f64::NAN).gt(n(1.0))));
        assert!(!bool_of(n(1.0).gt(n(f64::NAN))));
        assert!(!bool_of(n(f64::NAN).ge(n(1.0))));
        assert!(!bool_of(big(1).ge(n(f64::NAN))));
    }

    #[test]
    fn number_vs_bigint_each_operator() {
        assert!(bool_of(n(5.5).gt(big(5))));
        assert!(!bool_of(n(5.0).gt(big(5))));
        assert!(bool_of(n(5.0).ge(big(5))));
        assert!(!bool_of(n(4.5).ge(big(5))));
        assert!(bool_of(n(4.5).lt(big(5))));
        assert!(bool_of(n(5.0).le(big(5))));
        assert!(bool_of(n(f64::INFINITY).gt(big(5))));
        assert!(bool_of(n(f64::NEG_INFINITY).lt(big(5))));
    }

    #[test]
    fn string_lexicographic() {
        let s = |v: &str| -> Any { String::from_utf8(v).into() };
        assert!(bool_of(s("10").lt(s("9"))));
        assert!(!bool_of(s("9").lt(s("10"))));
    }

    #[test]
    fn bigint_vs_number_exact() {
        assert!(bool_of(big(5).lt(n(5.5))));
        assert!(!bool_of(big(5).lt(n(5.0))));
        assert!(bool_of(big(5).le(n(5.0))));
        assert!(bool_of(big(5).lt(n(f64::INFINITY))));
        assert!(!bool_of(big(5).lt(n(f64::NEG_INFINITY))));
    }

    #[test]
    fn large_bigint_vs_large_number_exact() {
        // 2^60 vs 2^60 + 2048 as a whole f64 (both exactly representable):
        // rounding the `BigInt` down to `f64` first would be wrong here,
        // since a naive `bi.to_f64() < f` could compare equal instead.
        assert!(bool_of(
            big(1i64 << 60).lt(n((1u64 << 60) as f64 + 2_048.0))
        ));
    }

    #[test]
    fn string_to_bigint_comparison() {
        let s = |v: &str| -> Any { String::from_utf8(v).into() };
        assert!(bool_of(s("10").lt(big(20))));
        assert!(bool_of(big(20).lt(s("30"))));
        assert!(!bool_of(s("abc").lt(big(20))));
        assert!(!bool_of(big(20).lt(s("abc"))));
    }
}
