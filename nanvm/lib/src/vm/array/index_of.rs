use super::Array;
use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any,
        position::{clamped, relative},
    },
};

impl Array {
    /// `Array.prototype.indexOf(x, from)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.indexof>): the first
    /// index at or after `from` whose element is `===` `x`, so `NaN` is never
    /// found and `0` finds `-0`, or `None`. `from` is a [`relative`] position
    /// clamped into the array, `0` for `undefined`. An empty array answers
    /// before `from` is converted.
    pub(crate) fn index_of(&self, x: crate::vm::VAny<'_>, from: Any) -> Option<u32> {
        let len = self.length();
        if len == 0 {
            return None;
        }
        let k = clamped(relative(from, len), len);
        (k..len).find(|&i| self.item(i).strict_eq(x))
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{Any, ToAny, ToArray, error, test::assert_throws, unstable::bigint_any};

    fn array() -> Array {
        [1.0.to_any(), f64::NAN.to_any(), 1.0.to_any(), 0.0.to_any()].to_array()
    }
    #[test]
    fn finds_by_strict_equality() {
        assert_eq!(
            array().index_of(1.0.to_any().view(), Any::undefined()),
            Some(0)
        );
        assert_eq!(
            array().index_of(f64::NAN.to_any().view(), Any::undefined()),
            None
        );
        assert_eq!(
            array().index_of((-0.0f64).to_any().view(), Any::undefined()),
            Some(3)
        );
    }

    #[test]
    fn from_a_position() {
        assert_eq!(array().index_of(1.0.to_any().view(), 1.0.to_any()), Some(2));
        assert_eq!(
            array().index_of(1.0.to_any().view(), (-2.0f64).to_any()),
            Some(2)
        );
        assert_eq!(array().index_of(1.0.to_any().view(), 4.0.to_any()), None);
    }

    #[test]
    fn empty_answers_before_converting() {
        let one: Any = bigint_any(1);
        assert_eq!(
            Array::default().index_of(1.0.to_any().view(), one.clone()),
            None
        );
        assert_throws(
            || array().index_of(1.0.to_any().view(), one),
            error::bigint_to_number(),
        );
    }
}
