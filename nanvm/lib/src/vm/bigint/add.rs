use core::ops::Add;

use crate::vm::BigInt;

/// Throws a `RangeError` if the sum exceeds `MAX_WORDS` words.
impl Add for BigInt {
    type Output = Self;
    fn add(self, rhs: Self) -> Self::Output {
        (&self).add(&rhs)
    }
}

impl Add for &BigInt {
    type Output = BigInt;
    fn add(self, rhs: Self) -> Self::Output {
        let rhs_sign = rhs.sign();
        self.add_signed(rhs, rhs_sign).within_limit()
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{
        bigint::test_util::{T, int, pos, pow2},
        error,
        test::assert_throws,
    };

    #[test]
    fn same_signs() {
        assert_eq!(int(3) + int(5), int(8));
        assert_eq!(int(-3) + int(-5), int(-8));
    }

    #[test]
    fn different_signs_rhs_magnitude_greater() {
        assert_eq!(int(3) + int(-5), int(-2));
        assert_eq!(int(-3) + int(5), int(2));
    }

    #[test]
    fn different_signs_lhs_magnitude_greater() {
        assert_eq!(int(5) + int(-3), int(2));
        assert_eq!(int(-5) + int(3), int(-2));
    }

    #[test]
    fn cancellation_to_zero() {
        assert_eq!(int(7) + int(-7), T::default());
        assert_eq!(int(-7) + int(7), T::default());
    }

    #[test]
    fn multi_word_carry() {
        let a: T = u64::MAX.into();
        let b: T = 1u64.into();
        assert_eq!(a + b, pos([0, 1]));
    }

    /// `2^1048575` is `MAX_WORDS` words; twice it is one word more.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn sum_at_and_past_the_limit() {
        assert_eq!(pow2(1_048_575) + int(0), pow2(1_048_575));
        assert_throws(
            || pow2(1_048_575) + pow2(1_048_575),
            error::bigint_too_large(),
        );
        assert_throws(
            || -pow2(1_048_575) + -pow2(1_048_575),
            error::bigint_too_large(),
        );
    }
}
