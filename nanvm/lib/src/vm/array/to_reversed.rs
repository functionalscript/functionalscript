use super::Array;
use crate::{common::sized_index::SizedIndex, vm::ToArray};

impl Array {
    /// `Array.prototype.toReversed()`
    /// (<https://tc39.es/ecma262/#sec-array.prototype.toreversed>): a new
    /// array of the elements in reverse order.
    pub(crate) fn to_reversed(&self) -> Array {
        (0..self.length())
            .rev()
            .map(|i| self.item(i).to_any())
            .to_array()
    }
}

#[cfg(test)]
mod tests {
    use super::Array;
    use crate::vm::{Any, ToAny, ToArray};

    #[test]
    fn reverses() {
        let a: Array = [1.0.to_any(), 2.0.to_any()].to_array();
        let r: Vec<Any> = a.to_reversed().into_iter().collect();
        assert_eq!(r, vec![2.0.to_any(), 1.0.to_any()]);
        assert_eq!(Array::default().to_reversed().into_iter().count(), 0);
    }
}
