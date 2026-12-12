use super::Array;
use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any,
        position::{clamped, relative},
    },
};

impl Array {
    /// `Array.prototype.includes(x, from)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.includes>): whether an
    /// element at or after `from` is `SameValueZero` to `x`, so `NaN` is
    /// found. `from` is a [`relative`] position clamped into the array, `0`
    /// for `undefined`. An empty array answers `false` before `from` is
    /// converted, so a bigint `from` throws only on a non-empty one.
    pub(crate) fn includes(&self, x: &Any, from: Any) -> bool {
        let len = self.length();
        if len == 0 {
            return false;
        }
        let k = clamped(relative(from, len), len);
        (k..len).any(|i| self.with_item(i, |v| v.same_value_zero(x)))
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{
        Any, String, ToAny, ToArray, error, test::assert_throws, unstable::bigint_any,
    };

    fn array() -> Array {
        [1.0.to_any(), f64::NAN.to_any(), 3.0.to_any()].to_array()
    }
    #[test]
    fn finds_by_same_value_zero() {
        assert!(array().includes(&3.0.to_any(), Any::undefined()));
        assert!(array().includes(&f64::NAN.to_any(), Any::undefined()));
        assert!(!array().includes(&2.0.to_any(), Any::undefined()));
        assert!(!array().includes(&String::from_utf8("1").into(), Any::undefined()));
    }

    #[test]
    fn from_a_position() {
        assert!(!array().includes(&1.0.to_any(), 1.0.to_any()));
        assert!(array().includes(&3.0.to_any(), (-1.0f64).to_any()));
        assert!(array().includes(&1.0.to_any(), (-9.0f64).to_any()));
        assert!(!array().includes(&3.0.to_any(), 3.0.to_any()));
    }

    #[test]
    fn empty_answers_before_converting() {
        let one: Any = bigint_any(1);
        assert!(!Array::default().includes(&1.0.to_any(), one.clone()));
        assert_throws(
            || array().includes(&1.0.to_any(), one),
            error::bigint_to_number(),
        );
    }
}
