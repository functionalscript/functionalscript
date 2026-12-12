use super::Array;
use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any, IVm, ToArray, error,
        position::{in_range, relative},
        throw,
    },
};

impl<A: IVm> Array<A> {
    /// `Array.prototype.with(index, value)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.with>): a copy with the
    /// element at `index` replaced by `value`. `index` is a [`relative`]
    /// position, unclamped: one outside the array is a `RangeError`, before
    /// anything is copied.
    pub(crate) fn with(&self, index: Any<A>, value: Any<A>) -> Array<A> {
        let len = self.length();
        let Some(k) = in_range(relative(index, len), len) else {
            throw(error::invalid_index::<A>());
        };
        (0..len)
            .map(|i| {
                if i == k {
                    value.clone()
                } else {
                    self[i].clone()
                }
            })
            .to_array()
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::{
        naive::Naive,
        vm::{Any, ToAny, ToArray, error, test::assert_throws},
    };

    type A = Naive;

    fn with(index: f64) -> Vec<Any<A>> {
        let a: Array<A> = [1.0.to_any(), 2.0.to_any()].to_array();
        a.with(index.to_any(), 0.0.to_any()).into_iter().collect()
    }

    #[test]
    fn replaces_one() {
        assert_eq!(with(0.0), vec![0.0.to_any(), 2.0.to_any()]);
        assert_eq!(with(-1.0), vec![1.0.to_any(), 0.0.to_any()]);
    }

    #[test]
    fn out_of_range_throws() {
        let invalid = error::invalid_index();
        assert_throws(|| with(2.0), invalid.clone());
        assert_throws(|| with(-3.0), invalid.clone());
        assert_throws(|| with(f64::INFINITY), invalid);
    }
}
