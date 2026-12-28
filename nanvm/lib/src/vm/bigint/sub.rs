use core::ops::Sub;

use crate::vm::BigInt;

/// Throws a `RangeError` if the difference exceeds `MAX_WORDS` words.
impl Sub for BigInt {
    type Output = Self;
    fn sub(self, rhs: Self) -> Self::Output {
        (&self).sub(&rhs)
    }
}

impl Sub for &BigInt {
    type Output = BigInt;
    fn sub(self, rhs: Self) -> Self::Output {
        let rhs_sign = rhs.sign().flip();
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
    fn same_signs_rhs_magnitude_greater() {
        assert_eq!(int(3) - int(5), int(-2));
        assert_eq!(int(-3) - int(-5), int(2));
    }

    #[test]
    fn same_signs_lhs_magnitude_greater() {
        assert_eq!(int(5) - int(3), int(2));
        assert_eq!(int(-5) - int(-3), int(-2));
    }

    #[test]
    fn cancellation_to_zero() {
        assert_eq!(int(7) - int(7), T::default());
        assert_eq!(int(-7) - int(-7), T::default());
    }

    #[test]
    fn different_signs() {
        assert_eq!(int(3) - int(-5), int(8));
        assert_eq!(int(-3) - int(5), int(-8));
    }

    #[test]
    fn multi_word_borrow() {
        // 2^64 - 1 = u64::MAX
        let a = pos([0, 1]);
        let b: T = 1u64.into();
        let expected: T = u64::MAX.into();
        assert_eq!(a - b, expected);
    }

    /// `2^1048575` is `MAX_WORDS` words; minus its negation is one word more.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn difference_at_and_past_the_limit() {
        assert_eq!(pow2(1_048_575) - int(0), pow2(1_048_575));
        assert_throws(
            || pow2(1_048_575) - -pow2(1_048_575),
            error::bigint_too_large(),
        );
        assert_throws(
            || -pow2(1_048_575) - pow2(1_048_575),
            error::bigint_too_large(),
        );
    }
}
