use super::{Array, create::create};
use crate::vm::VAny;
use crate::{
    common::sized_index::SizedIndex,
    vm::position::{clamped, relative},
};

impl Array {
    /// `Array.prototype.toSpliced(start, skip, ...items)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.tospliced>): a copy with
    /// `skip` elements from `start` removed and `items` put in their place.
    ///
    /// `start` is a [`relative`] position clamped into the array, `0` when
    /// absent. How many are removed depends on what the call passed, not
    /// only on the values: none when `start` is absent, the rest of the
    /// array when `skip` is, and otherwise `ToIntegerOrInfinity(skip)`
    /// clamped to what remains — so `toSpliced(0)` empties the array where
    /// `toSpliced(0, undefined)` removes nothing. A result past the length
    /// limit is the `RangeError` [`create`] throws.
    pub(crate) fn to_spliced<'a>(
        &self,
        start: Option<VAny<'_>>,
        skip: Option<VAny<'_>>,
        items: impl ExactSizeIterator<Item = VAny<'a>>,
    ) -> Array {
        let len = self.length();
        let passed = start.is_some();
        let from = start.map_or(0, |v| clamped(relative(v, len), len));
        let remaining = len - from;
        let skip = match (passed, skip) {
            (false, _) => 0,
            (true, None) => remaining,
            (true, Some(skip)) => clamped(skip.to_integer_or_infinity(), remaining),
        };
        let new_len = u64::from(len - skip) + items.len() as u64;
        create(
            new_len,
            (0..from)
                .map(|i| self.item(i).to_any())
                .chain(items.map(VAny::to_any))
                .chain((from + skip..len).map(|i| self.item(i).to_any())),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{Any, ToAny, ToArray};

    fn spliced(start: Option<Any>, skip: Option<Any>, items: &[f64]) -> Vec<Any> {
        let a: Array = [1.0.to_any(), 2.0.to_any(), 3.0.to_any()].to_array();
        let items: Array = items.iter().map(|v| (*v).to_any()).to_array();
        a.to_spliced(
            start.as_ref().map(Any::view),
            skip.as_ref().map(Any::view),
            items.as_slice().iter().map(Any::view),
        )
        .into_iter()
        .collect()
    }
    fn n(v: f64) -> Option<Any> {
        Some(v.to_any())
    }
    fn ns(v: &[f64]) -> Vec<Any> {
        v.iter().map(|v| (*v).to_any()).collect()
    }

    #[test]
    fn what_was_passed_decides_the_count() {
        let undefined = Some(Any::undefined());
        assert_eq!(spliced(None, None, &[]), ns(&[1.0, 2.0, 3.0]));
        assert_eq!(spliced(n(1.0), None, &[]), ns(&[1.0]));
        assert_eq!(spliced(n(1.0), undefined, &[]), ns(&[1.0, 2.0, 3.0]));
    }

    #[test]
    fn removes_and_inserts() {
        assert_eq!(
            spliced(n(1.0), n(1.0), &[9.0, 8.0]),
            ns(&[1.0, 9.0, 8.0, 3.0])
        );
        assert_eq!(spliced(n(-1.0), n(9.0), &[]), ns(&[1.0, 2.0]));
        assert_eq!(spliced(n(0.0), n(-1.0), &[0.0]), ns(&[0.0, 1.0, 2.0, 3.0]));
        assert_eq!(spliced(n(9.0), n(1.0), &[4.0]), ns(&[1.0, 2.0, 3.0, 4.0]));
    }
}
