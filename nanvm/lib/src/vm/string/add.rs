use core::ops::{Add, AddAssign};

use super::String;
use crate::vm::{ContainerWrapper, internal::IContainer};

impl String {
    /// The code units of `self` and then of `other`, copied in bulk into
    /// one new string ([`IContainer::concat`]).
    pub fn concat(&self, other: &Self) -> Self {
        String(self.internal().concat(other.internal()))
    }
}

impl Add for String {
    type Output = Self;
    fn add(self, rhs: Self) -> Self::Output {
        self.concat(&rhs)
    }
}

impl AddAssign for String {
    fn add_assign(&mut self, other: Self) {
        *self = self.clone() + other;
    }
}
