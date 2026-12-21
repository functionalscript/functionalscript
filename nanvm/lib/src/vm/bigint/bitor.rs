use core::ops::BitOr;

use crate::vm::BigInt;

impl BitOr for BigInt {
    type Output = Self;
    fn bitor(self, rhs: Self) -> Self::Output {
        (&self).bitor(&rhs)
    }
}

impl BitOr for &BigInt {
    type Output = BigInt;
    fn bitor(self, rhs: Self) -> Self::Output {
        self.bitwise_op(rhs, |a, b| a | b, |a_neg, b_neg| a_neg || b_neg)
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::bigint::test_util::{int, neg};

    #[test]
    fn both_positive() {
        assert_eq!(int(0b1100) | int(0b1010), int(0b1110));
    }

    #[test]
    fn both_negative() {
        // -2 | -3 == -1: 0b...110 | 0b...101 == 0b...111.
        assert_eq!(int(-2) | int(-3), int(-1));
    }

    #[test]
    fn mixed_signs() {
        // 5 | -1 == -1 (OR with all-ones is all-ones).
        assert_eq!(int(5) | int(-1), int(-1));
        assert_eq!(int(-1) | int(5), int(-1));
    }

    #[test]
    fn with_zero() {
        assert_eq!(int(0) | int(0), int(0));
        assert_eq!(int(12_345) | int(0), int(12_345));
        assert_eq!(int(-12_345) | int(0), int(-12_345));
    }

    #[test]
    fn different_word_lengths() {
        // x = -(2^64), a two-word magnitude; y = -1, a one-word magnitude
        // zero-extended to match. -1's all-ones two's-complement word ORs
        // with anything to stay all-ones, so the result is -1.
        let x = neg([0u64, 1u64]);
        let y = int(-1);
        let expected = int(-1);
        assert_eq!(x | y, expected);
    }
}
