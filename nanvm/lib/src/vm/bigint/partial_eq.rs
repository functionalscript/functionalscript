use crate::vm::{BigInt, IContainer, IVm};
use std::cmp::Ordering;

/// Equality uses descriptor identity for literals from the same pool. All
/// other pairs use the numeric ordering of their normalized sign and words.
impl<A: IVm> PartialEq for BigInt<A> {
    fn eq(&self, other: &Self) -> bool {
        self.0
            .literal_eq(&other.0)
            .unwrap_or_else(|| self.cmp(other) == Ordering::Equal)
    }
}

impl<A: IVm> Eq for BigInt<A> {}
