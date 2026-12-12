use crate::{
    common::sized_index::SizedIndex,
    sign::Sign,
    vm::{BigInt, IVm, error, throw},
};

impl<A: IVm> BigInt<A> {
    /// `**`. Not a `core::ops` trait — Rust has no operator for
    /// exponentiation, so this is a plain method, the same as `Any::pow`
    /// one level up.
    ///
    /// Exponentiation by squaring, walking the exponent's own bits rather
    /// than converting it to a Rust integer, so an exponent wider than
    /// `u64` still works.
    ///
    /// # Panics
    /// Throws a VM `RangeError` for a negative exponent or a power
    /// longer than `MAX_WORDS` words.
    pub fn pow(self, rhs: Self) -> Self {
        if rhs.sign() == Sign::Negative {
            throw::<A>(error::negative_exponent());
        }
        let exponent: Vec<u64> = rhs.index_iter().collect();
        // The word count times 64 overcounts: only bits up to the top word's
        // own highest set bit are ever meaningful. Squaring `base` beyond
        // that point would still be correct (the skipped bits are all zero,
        // so no further multiply ever triggers) but blows `base` up to an
        // astronomically large, wholly unused magnitude, so the loop stops
        // there instead.
        let bit_len = match exponent.last() {
            None => 0,
            Some(&top) => (exponent.len() as u32 - 1) * 64 + (64 - top.leading_zeros()),
        };

        let mut result = Self::from(1u64);
        let mut base = self;
        for bit in 0..bit_len {
            if (exponent[(bit / 64) as usize] >> (bit % 64)) & 1 != 0 {
                result = result * base.clone();
            }
            if bit + 1 < bit_len {
                base = base.clone() * base;
            }
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{
        bigint::test_util::{T, int},
        error,
        test::assert_throws,
    };

    /// A power past the size limit is the `RangeError` `*` throws, not a
    /// result grown without bound: `2^(2^20)` has 16385 words.
    #[test]
    fn power_past_the_limit() {
        assert_throws(|| int(2).pow(int(1 << 20)), error::bigint_too_large());
    }

    #[test]
    fn zero_exponent_gives_one() {
        assert_eq!(int(5).pow(int(0)), int(1));
        assert_eq!(int(0).pow(int(0)), int(1));
    }

    #[test]
    fn positive_exponent() {
        assert_eq!(int(2).pow(int(10)), int(1_024));
    }

    #[test]
    fn negative_base_odd_and_even_exponent() {
        assert_eq!(int(-2).pow(int(3)), int(-8));
        assert_eq!(int(-2).pow(int(2)), int(4));
    }

    #[test]
    fn negative_exponent_throws() {
        assert_throws(|| int(2).pow(int(-1)), error::negative_exponent());
    }

    #[test]
    fn zero_base_positive_exponent() {
        assert_eq!(int(0).pow(int(5)), T::default());
    }
}
