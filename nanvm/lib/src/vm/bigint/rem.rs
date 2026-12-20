use core::ops::Rem;

use crate::vm::BigInt;

impl Rem for BigInt {
    type Output = Self;

    /// The remainder of [`BigInt::div_mod`].
    fn rem(self, rhs: Self) -> Self::Output {
        (&self).rem(&rhs)
    }
}

impl Rem for &BigInt {
    type Output = BigInt;

    /// The remainder of [`BigInt::div_mod`].
    fn rem(self, rhs: Self) -> Self::Output {
        self.divide(rhs).1
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{
        bigint::test_util::{T, int, pos},
        error,
        test::assert_throws,
    };

    #[test]
    fn sign_follows_dividend() {
        assert_eq!(int(10) % int(3), int(1));
        assert_eq!(int(-10) % int(3), int(-1));
        assert_eq!(int(10) % int(-3), int(1));
        assert_eq!(int(-10) % int(-3), int(-1));
    }

    #[test]
    fn zero_dividend() {
        assert_eq!(int(0) % int(5), T::default());
    }

    #[test]
    fn exact_division_gives_zero() {
        assert_eq!(int(12) % int(4), T::default());
    }

    #[test]
    fn dividend_smaller_than_divisor() {
        assert_eq!(int(3) % int(10), int(3));
    }

    #[test]
    fn zero_divisor_throws() {
        assert_throws(|| int(5) % int(0), error::division_by_zero());
    }

    #[test]
    fn multi_word_remainder() {
        // 2^64 % (2^64 - 1) = 1
        let a = pos([0, 1]);
        let b: T = u64::MAX.into();
        assert_eq!(a % b, int(1));
    }

    #[test]
    fn multi_word_dividend_single_word_divisor() {
        // (3 * 2^64 + 7) % 5 = (3*2^64 mod 5 + 7) mod 5; 2^64 mod 5 == 1, so
        // this is (3 + 7) mod 5 == 0.
        let a = pos([7, 3]);
        let b: T = 5u64.into();
        assert_eq!(a % b, T::default());
    }
}
