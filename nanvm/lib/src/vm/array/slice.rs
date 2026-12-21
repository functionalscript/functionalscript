use super::Array;
use crate::vm::VAny;
use crate::{
    common::sized_index::SizedIndex,
    vm::{ToArray, position::relative_range},
};

impl Array {
    /// `Array.prototype.slice(start, end)`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.slice>): a new array of
    /// the elements from `start` up to, not including, `end`, the
    /// [`relative_range`] they name. An empty range is `[]`.
    pub(crate) fn slice(&self, start: VAny<'_>, end: VAny<'_>) -> Array {
        let range = relative_range(start, end, self.length());
        range.map(|i| self.item(i).to_any()).to_array()
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{Any, Nullish, ToAny, ToArray};

    fn array() -> Array {
        [1.0.to_any(), 2.0.to_any(), 3.0.to_any()].to_array()
    }
    fn slice(start: f64, end: Any) -> Vec<Any> {
        array()
            .slice(start.to_any().view(), end.view())
            .into_iter()
            .collect()
    }

    #[test]
    fn ranges() {
        let undefined = Any::undefined;
        assert_eq!(slice(1.0, undefined()), vec![2.0.to_any(), 3.0.to_any()]);
        assert_eq!(slice(0.0, 2.0.to_any()), vec![1.0.to_any(), 2.0.to_any()]);
        assert_eq!(slice(-2.0, (-1.0f64).to_any()), vec![2.0.to_any()]);
        assert_eq!(slice(2.0, 1.0.to_any()), vec![]);
        assert_eq!(slice(-9.0, 9.0.to_any()).len(), 3);
        assert_eq!(slice(0.0, Nullish::Null.to_any()), vec![]);
    }
}
