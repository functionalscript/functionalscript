use super::Array;
use crate::vm::VAny;
use crate::{
    common::sized_index::SizedIndex,
    vm::position::{in_range, relative},
};

impl Array {
    /// `Array.prototype.at(index)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.at>): the element at
    /// `index`, counted from the end when negative, and `undefined` out of
    /// range. The index is `ToIntegerOrInfinity` of the argument, so `1.7`
    /// reads element `1`, `"1"` too, and a missing argument — `undefined`,
    /// which is `NaN` as a number — reads element `0`. The one throw is the
    /// conversion's: a bigint argument is the `TypeError` `ToNumber` throws
    /// for one.
    ///
    /// The position is [`relative`]'s, unclamped: an infinite relative
    /// index lands out of range on either side, so `item` is reached
    /// only with an index the range check admitted.
    pub(crate) fn at<'a>(&'a self, index: VAny<'_>) -> VAny<'a> {
        let k = relative(index, self.length());
        in_range(k, self.length()).map_or(crate::vm::view::UNDEFINED, |i| self.item(i))
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{
        Any, String, ToAny, ToArray, error, test::assert_throws, unstable::bigint_any,
    };

    fn array() -> Array {
        [10.0.to_any(), 20.0.to_any(), 30.0.to_any()].to_array()
    }
    #[test]
    fn from_the_start_and_the_end() {
        assert_eq!(*array().at(0.0.to_any().view()), 10.0.to_any());
        assert_eq!(*array().at(2.0.to_any().view()), 30.0.to_any());
        assert_eq!(*array().at((-1.0f64).to_any().view()), 30.0.to_any());
        assert_eq!(*array().at((-3.0f64).to_any().view()), 10.0.to_any());
    }

    #[test]
    fn out_of_range_is_undefined() {
        assert_eq!(*array().at(3.0.to_any().view()), Any::undefined());
        assert_eq!(*array().at((-4.0f64).to_any().view()), Any::undefined());
        assert_eq!(*array().at(f64::INFINITY.to_any().view()), Any::undefined());
        assert_eq!(
            *array().at(f64::NEG_INFINITY.to_any().view()),
            Any::undefined()
        );
        assert_eq!(*Array::default().at(0.0.to_any().view()), Any::undefined());
    }

    /// The index is `ToIntegerOrInfinity` of the argument: truncated, a
    /// string converted, `undefined` and `NaN` zero.
    #[test]
    fn index_is_converted() {
        assert_eq!(*array().at(1.7.to_any().view()), 20.0.to_any());
        assert_eq!(*array().at((-0.5f64).to_any().view()), 10.0.to_any());
        assert_eq!(
            *array().at(Any::from(String::from_utf8("1")).view()),
            20.0.to_any()
        );
        assert_eq!(*array().at(Any::undefined().view()), 10.0.to_any());
        assert_eq!(*array().at(f64::NAN.to_any().view()), 10.0.to_any());
    }

    /// A bigint index is the `TypeError` `ToNumber` throws for one.
    #[test]
    fn bigint_index_throws() {
        let one: Any = bigint_any(1);
        assert_throws(
            || array().at(one.view()).to_any(),
            error::bigint_to_number(),
        );
    }
}
