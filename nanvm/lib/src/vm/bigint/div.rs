use core::ops::Div;

use crate::vm::BigInt;

impl Div for BigInt {
    type Output = Self;

    /// The quotient of [`BigInt::div_mod`].
    fn div(self, rhs: Self) -> Self::Output {
        (&self).div(&rhs)
    }
}

impl Div for &BigInt {
    type Output = BigInt;

    /// The quotient of [`BigInt::div_mod`].
    fn div(self, rhs: Self) -> Self::Output {
        self.divide(rhs).0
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
    fn truncates_toward_zero() {
        assert_eq!(int(10) / int(3), int(3));
        assert_eq!(int(-10) / int(3), int(-3));
        assert_eq!(int(10) / int(-3), int(-3));
        assert_eq!(int(-10) / int(-3), int(3));
    }

    #[test]
    fn exact_division() {
        assert_eq!(int(12) / int(4), int(3));
    }

    #[test]
    fn zero_dividend() {
        assert_eq!(int(0) / int(5), T::default());
    }

    #[test]
    fn dividend_smaller_than_divisor_truncates_to_zero() {
        assert_eq!(int(3) / int(10), T::default());
    }

    #[test]
    fn zero_divisor_throws() {
        assert_throws(|| int(5) / int(0), error::division_by_zero());
    }

    #[test]
    fn multi_word_dividend() {
        // 2^64 / 2 = 2^63
        let a = pos([0, 1]);
        let b: T = 2u64.into();
        assert_eq!(a / b, (1u64 << 63).into());
    }

    #[test]
    fn multi_word_result() {
        // (3 * 2^64) / 3 = 2^64
        let a = pos([0, 3]);
        let b: T = 3u64.into();
        assert_eq!(a / b, pos([0, 1]));
    }
}
