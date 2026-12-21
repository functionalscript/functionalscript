use super::Array;
use crate::vm::VAny;
use crate::{common::sized_index::SizedIndex, vm::position::relative};

impl Array {
    /// `Array.prototype.lastIndexOf(x, from)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.lastindexof>): the last
    /// index at or before `from` whose element is `===` `x`, or `None`.
    ///
    /// `from` is `None` when the call passed none, and then the search starts
    /// at the end. A passed `undefined` is not the same: it converts to `0`,
    /// so `[1, 1].lastIndexOf(1, undefined)` is `0` where
    /// `[1, 1].lastIndexOf(1)` is `1`. A [`relative`] `from` past the end
    /// starts at the end, and one before the start finds nothing. An empty
    /// array answers before `from` is converted.
    pub(crate) fn last_index_of(&self, x: VAny<'_>, from: Option<VAny<'_>>) -> Option<u32> {
        let len = self.length();
        if len == 0 {
            return None;
        }
        let last = f64::from(len - 1);
        let k = match from {
            Some(from) => relative(from, len).min(last),
            None => last,
        };
        if k < 0.0 {
            return None;
        }
        (0..=k as u32).rev().find(|&i| self.item(i).strict_eq(x))
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{Any, ToAny, ToArray, error, test::assert_throws, unstable::bigint_any};

    fn array() -> Array {
        [1.0.to_any(), 2.0.to_any(), 1.0.to_any()].to_array()
    }

    #[test]
    fn from_the_end() {
        assert_eq!(array().last_index_of(1.0.to_any().view(), None), Some(2));
        assert_eq!(array().last_index_of(3.0.to_any().view(), None), None);
        assert_eq!(
            [f64::NAN.to_any()]
                .to_array()
                .last_index_of(f64::NAN.to_any().view(), None),
            None
        );
    }

    /// A passed `undefined` is `0`, not the end.
    #[test]
    fn passed_undefined_is_zero() {
        let undefined: Any = Any::undefined();
        assert_eq!(
            array().last_index_of(1.0.to_any().view(), Some(undefined.view())),
            Some(0)
        );
    }

    #[test]
    fn from_a_position() {
        let at = |from: f64| array().last_index_of(1.0.to_any().view(), Some(from.to_any().view()));
        assert_eq!(at(1.0), Some(0));
        assert_eq!(at(9.0), Some(2));
        assert_eq!(at(-2.0), Some(0));
        assert_eq!(at(-4.0), None);
        assert_eq!(at(f64::NEG_INFINITY), None);
        assert_eq!(at(f64::INFINITY), Some(2));
    }

    #[test]
    fn empty_answers_before_converting() {
        let one: Any = bigint_any(1);
        assert_eq!(
            Array::default().last_index_of(1.0.to_any().view(), Some(one.clone().view())),
            None
        );
        assert_throws(
            || array().last_index_of(1.0.to_any().view(), Some(one.view())),
            error::bigint_to_number(),
        );
    }
}
