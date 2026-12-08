use crate::vm::{BigInt, IContainer};
use std::cmp::Ordering;

/// Equality of two static literals is descriptor identity. All other pairs
/// use the numeric ordering of their normalized sign and words.
impl PartialEq for BigInt {
    fn eq(&self, other: &Self) -> bool {
        self.0
            .literal_eq(&other.0)
            .unwrap_or_else(|| self.cmp(other) == Ordering::Equal)
    }
}

impl Eq for BigInt {}
