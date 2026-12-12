use std::ops::Neg;

use crate::{common::sized_index::SizedIndex, vm::BigInt};

impl Neg for BigInt {
    type Output = Self;
    fn neg(self) -> Self::Output {
        if self.is_zero() {
            self
        } else {
            Self::unchecked_new(self.sign().flip(), self.index_iter())
        }
    }
}
