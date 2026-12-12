use core::iter::empty;

use crate::{sign::Sign, vm::BigInt};

impl Default for BigInt {
    fn default() -> Self {
        Self::unchecked_new(Sign::Positive, empty())
    }
}
