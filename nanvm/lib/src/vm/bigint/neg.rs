use std::ops::Neg;

use crate::{common::sized_index::SizedIndex, vm::BigInt};

impl Neg for BigInt {
    type Output = Self;
    fn neg(self) -> Self::Output {
        (&self).neg()
    }
}

impl Neg for &BigInt {
    type Output = BigInt;
    fn neg(self) -> Self::Output {
        if self.is_zero() {
            BigInt::default()
        } else {
            BigInt::unchecked_new(self.sign().flip(), (0..self.length()).map(|i| self.item(i)))
        }
    }
}
