mod abs;
mod add;
mod binary64;
mod ceil;
mod clz32;
mod debug;
mod div;
mod floor;
mod format;
mod from;
mod imul;
mod int32_coercion;
mod max;
mod min;
mod mul;
mod neg;
mod pow;
mod rem;
mod sqrt;
mod sub;
mod to_integer_or_infinity;
mod trunc;

/// A JavaScript number: an `f64` that holds one `NaN`.
///
/// FunctionalScript has one `NaN`: nothing in the language tells two apart,
/// so a sign or payload a host operation left on one — `-NaN` flips the
/// sign, x86's `0 / 0` sets it — is dropped where an `f64` becomes a
/// `Number`, and every operator's result passes back through the same
/// conversion. The field is private, so there is no other way to build one,
/// and a NaN-boxing VM, which keeps its boxed values in the negative quiet
/// `NaN`s, can store the bits as they are.
///
/// This is the VM's number: a literal or a parsed string becomes one once,
/// and the VM computes on it from there — the ECMAScript operations on a
/// `Number` are its methods and operators. An `f64` is read back out only
/// where a leaf needs IEEE 754 arithmetic Rust already has, and at a
/// test's edge to look at the bits.
///
/// `PartialOrd` is IEEE 754's: a `NaN` compares with nothing, which is
/// exactly the `undefined` a relational operator's abstract comparison
/// answers.
#[repr(transparent)]
#[derive(Clone, Copy, PartialEq, PartialOrd)]
pub struct Number(f64);

/// The names are JavaScript's, in Rust's casing: `Number.NaN` is `NAN`,
/// `Number.isFinite` is `is_finite`, and each does what its original does.
impl Number {
    /// `Number.NaN` — the one `NaN`: quiet, positive, empty payload.
    pub const NAN: Self = Self(f64::from_bits(0x7ff8_0000_0000_0000));

    /// The bits a `Number` of `v` holds: every `NaN` is [`Number::NAN`], and
    /// everything else keeps its bits. What `From<f64>` does, where a
    /// constant is compiled.
    pub(in crate::vm) const fn canonical_bits(v: f64) -> u64 {
        let bits = v.to_bits();
        if bits & 0x7fff_ffff_ffff_ffff > 0x7ff0_0000_0000_0000 {
            0x7ff8_0000_0000_0000
        } else {
            bits
        }
    }

    /// The number of these bits, which are a `Number`'s own: the way back
    /// from where a value keeps them.
    pub(in crate::vm) const fn from_canonical_bits(bits: u64) -> Self {
        Self(f64::from_bits(bits))
    }

    /// `Number.isNaN(self)`.
    pub fn is_nan(self) -> bool {
        self.0.is_nan()
    }

    /// `Number.isFinite(self)`: neither a `NaN` nor an infinity.
    pub fn is_finite(self) -> bool {
        self.0.is_finite()
    }
}

#[cfg(test)]
mod tests {
    use super::Number;
    use crate::vm::{Any, ToAny, Unpacked, numeric::Numeric, primitive::Primitive};

    pub(super) fn bits(v: Number) -> u64 {
        f64::from(v).to_bits()
    }

    /// Every `NaN` a host can hand over — the sign flipped, a payload set,
    /// a signaling one — is the canonical `NaN` once it is a `Number`.
    #[test]
    fn every_nan_is_the_canonical_one() {
        for v in [
            f64::NAN,
            -f64::NAN,
            f64::from_bits(0x7ff8_0000_0000_0001),
            f64::from_bits(0xfff8_0000_0000_0001),
            f64::from_bits(0x7ff0_0000_0000_0001),
        ] {
            assert!(v.is_nan());
            assert_eq!(bits(v.into()), bits(Number::NAN));
        }
    }

    /// Only a `NaN` is touched: `-0` keeps its sign, and every other bit
    /// pattern is passed through as it came, and comes back the same.
    #[test]
    fn other_numbers_keep_their_bits() {
        for v in [
            0.0,
            -0.0,
            1.5,
            f64::INFINITY,
            f64::NEG_INFINITY,
            f64::MIN_POSITIVE,
            f64::from_bits(1),
        ] {
            assert_eq!(bits(v.into()), v.to_bits());
        }
    }

    /// `ToNumber` of a boolean is exact: `true` is `1`, `false` is `0`.
    #[test]
    fn from_bool() {
        assert_eq!(bits(true.into()), 1.0f64.to_bits());
        assert_eq!(bits(false.into()), 0.0f64.to_bits());
    }

    /// The paths a number takes into a VM value all go through `Number`: a
    /// bare `f64`, a `Numeric`, a `Primitive`, and an operator on `Any`.
    #[test]
    fn every_way_in_canonicalizes() {
        let number_bits = |v: Any| match v.unpack() {
            Unpacked::Number(n) => bits(n),
            _ => panic!("a number"),
        };
        let nan = -f64::NAN;
        assert_ne!(nan.to_bits(), bits(Number::NAN));
        assert_eq!(number_bits(nan.to_any()), bits(Number::NAN));
        assert_eq!(
            number_bits(Numeric::Number(nan.into()).into()),
            bits(Number::NAN)
        );
        assert_eq!(
            number_bits(Primitive::Number(nan.into()).into()),
            bits(Number::NAN)
        );
        let negated: Any = -f64::NAN.to_any();
        assert_eq!(number_bits(negated), bits(Number::NAN));
    }
}
