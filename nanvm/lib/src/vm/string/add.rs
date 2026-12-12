use core::ops::{Add, AddAssign};

use super::String;
use crate::{
    common::sized_index::SizedIndex,
    vm::{ContainerWrapper, internal::IContainer},
};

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
        if self.is_empty() {
            rhs
        } else if rhs.is_empty() {
            self
        } else {
            self.concat(&rhs)
        }
    }
}

impl AddAssign for String {
    fn add_assign(&mut self, other: Self) {
        *self = self.clone() + other;
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{ContainerWrapper, IComplex, String, ToAny, ToString, known_strings};

    #[test]
    fn adding_empty_reuses_the_other_string() {
        for text in [
            String::from_static(&known_strings::TRUE),
            String::from_utf8("abc"),
        ] {
            for empty in [String::default(), [].to_string()] {
                let left = empty.clone() + text.clone();
                let right = text.clone() + empty;
                assert!(left.internal().ptr_eq(text.internal()));
                assert!(right.internal().ptr_eq(text.internal()));
            }
        }
        assert_eq!(String::default() + String::default(), String::default());
    }

    #[test]
    fn adding_empty_still_converts_the_other_operand() {
        let empty = String::default().to_any();
        let expected = String::from_utf8("42").to_any();
        assert_eq!((empty.clone() + 42.0.to_any()).unwrap(), expected);
        assert_eq!((42.0.to_any() + empty).unwrap(), expected);
    }
}
