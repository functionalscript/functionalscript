use super::MAX_WORDS;
use crate::{
    common::sized_index::SizedIndex,
    vm::{BigInt, error, throw},
};

use std::ops::Mul;

// BigInt's Mul is implemented here, not under impls, because it needs private BigInt's stuff.
/// Throws a `RangeError` if the product exceeds `MAX_WORDS` words.
impl Mul for BigInt {
    type Output = Self;

    fn mul(self, rhs: Self) -> Self::Output {
        (&self).mul(&rhs)
    }
}

impl Mul for &BigInt {
    type Output = BigInt;

    fn mul(self, rhs: Self) -> Self::Output {
        if self.is_zero() || rhs.is_zero() {
            return BigInt::default();
        }

        let lhs_max = self.length() - 1;
        let rhs_max = rhs.length() - 1;

        // The product has `lhs + rhs` words or one fewer, so this refuses
        // before anything is allocated every product that is surely past the
        // limit, and bounds the buffer below by `MAX_WORDS + 1` words (128
        // KiB). The product of that many words is checked again once it is
        // normalized.
        if u64::from(lhs_max) + u64::from(rhs_max) + 1 > MAX_WORDS {
            throw(error::bigint_too_large());
        }

        // TODO: 1. Implement Karatsuba multiplication for large numbers.
        //       2. For 'value', create mutable BigInt instead of Vec<u64>.
        //       3. Ask self, _rhs for mutable access and operate in-place on one of them (if available).
        let total_max = lhs_max + rhs_max + 1;
        let mut value: Vec<u64> = Vec::new();
        if value.try_reserve_exact((total_max + 1) as usize).is_err() {
            throw(error::bigint_too_large());
        }
        value.resize((total_max + 1) as usize, 0);
        let mut i: u32 = 0;
        while i < total_max {
            let mut j = i.saturating_sub(rhs_max);
            let max = if i < lhs_max { i } else { lhs_max };
            while j <= max {
                value =
                    BigInt::add_to_vec(value, i, self.item(j) as u128 * rhs.item(i - j) as u128);
                j += 1;
            }
            i += 1;
        }

        BigInt::normalize_new(self.sign() * rhs.sign(), value).within_limit()
    }
}

impl BigInt {
    /// Reads one more digit as `self * base + digit`. Both operations
    /// check the size limit because adding the digit can carry into
    /// another word even if the product fits.
    pub(crate) fn mul_add(&self, base: &Self, digit: u64) -> Self {
        self * base + Self::from(digit)
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{
        bigint::test_util::{T, int, pow2},
        error,
        test::assert_throws,
    };

    #[test]
    fn sign_combinations() {
        assert_eq!(int(3) * int(5), int(15));
        assert_eq!(int(-3) * int(5), int(-15));
        assert_eq!(int(3) * int(-5), int(-15));
        assert_eq!(int(-3) * int(-5), int(15));
    }

    /// The carry `mul_add` exists for: `2^1048576 − 1` is 16384 words, so
    /// times one it passes `*`, and plus one it is 16385. The step refuses it;
    /// with the digit zero it is the same number and passes.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn mul_add_checks_its_sum() {
        let ones = pow2(1_048_575) + (pow2(1_048_575) - int(1));
        assert_eq!(ones.mul_add(&int(1), 0), ones);
        assert_throws(|| ones.mul_add(&int(1), 1), error::bigint_too_large());
    }

    #[test]
    fn zero_operand() {
        assert_eq!(int(3) * int(0), T::default());
        assert_eq!(int(0) * int(-3), T::default());
    }

    /// A product of exactly `MAX_WORDS` words, 16384, is a product: `2^62`
    /// is one word, `2^1048513` is 16383, and their product is
    /// `2^1048575`. The operands are lopsided to keep the work small.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn product_at_the_limit() {
        assert_eq!(pow2(62) * pow2(1_048_513), pow2(1_048_575));
        assert_eq!(-pow2(62) * pow2(1_048_513), -pow2(1_048_575));
    }

    /// One word more is `RangeError`, whichever of the two checks sees it.
    /// `2^63` times `2^1048513` passes the first, which looks at the operands'
    /// lengths, and is refused by the second once its 16385 words are known.
    /// `2^64` (two words) times `2^1048575` (16384) is refused by the first,
    /// before anything is allocated.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn product_past_the_limit() {
        assert_throws(|| pow2(63) * pow2(1_048_513), error::bigint_too_large());
        assert_throws(|| -pow2(63) * pow2(1_048_513), error::bigint_too_large());
        assert_throws(|| pow2(64) * pow2(1_048_575), error::bigint_too_large());
    }
}
