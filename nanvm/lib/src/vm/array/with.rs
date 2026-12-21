use super::Array;
use crate::vm::VAny;
use crate::{
    common::sized_index::SizedIndex,
    vm::{
        ToArray, error,
        position::{in_range, relative},
        throw,
    },
};

impl Array {
    /// `Array.prototype.with(index, value)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.with>): a copy with the
    /// element at `index` replaced by `value`. `index` is a [`relative`]
    /// position, unclamped: one outside the array is a `RangeError`, before
    /// anything is copied.
    pub(crate) fn with(&self, index: VAny<'_>, value: VAny<'_>) -> Array {
        let len = self.length();
        let Some(k) = in_range(relative(index, len), len) else {
            throw(error::invalid_index());
        };
        (0..len)
            .map(|i| {
                if i == k {
                    value.to_any()
                } else {
                    self.item(i).to_any()
                }
            })
            .to_array()
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{Any, ToAny, ToArray, error, test::assert_throws};

    fn with(index: f64) -> Vec<Any> {
        let a: Array = [1.0.to_any(), 2.0.to_any()].to_array();
        a.with(index.to_any().view(), 0.0.to_any().view())
            .into_iter()
            .collect()
    }

    #[test]
    fn replaces_one() {
        assert_eq!(with(0.0), vec![0.0.to_any(), 2.0.to_any()]);
        assert_eq!(with(-1.0), vec![1.0.to_any(), 0.0.to_any()]);
    }

    #[test]
    fn out_of_range_throws() {
        assert_throws(|| with(2.0), error::invalid_index());
        assert_throws(|| with(-3.0), error::invalid_index());
        assert_throws(|| with(f64::INFINITY), error::invalid_index());
    }
}
