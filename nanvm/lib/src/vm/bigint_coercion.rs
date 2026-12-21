use crate::vm::{
    BigInt, error, primitive::Primitive, string_numeric_literal::string_to_bigint, throw,
};

impl Primitive {
    /// The explicit BigInt operator accepts integral numbers as well as the
    /// primitives accepted by abstract ToBigInt.
    #[inline]
    pub(crate) fn into_bigint(self) -> BigInt {
        match self {
            Self::Nullish(_) => throw(error::unexpected_type()),
            Self::Boolean(value) => u64::from(value).into(),
            Self::Number(value) => {
                BigInt::from_integral(value).unwrap_or_else(|| throw(error::number_to_bigint()))
            }
            Self::String(value) => read_string(&value),
            Self::BigInt(value) => value,
        }
    }
}

pub(super) fn read_string(value: &crate::vm::String) -> BigInt {
    string_to_bigint(&std::string::String::from(value))
        .unwrap_or_else(|| throw(error::string_to_bigint()))
}

#[cfg(test)]
mod tests {
    use crate::vm::{
        Any, BigInt, Nullish, String, ToAny, ToArray, ToObject, error, test::assert_throws,
    };

    fn converted(value: Any, expected: i64) {
        assert_eq!(value.bigint(), BigInt::from(expected).to_any());
    }

    #[test]
    fn primitives() {
        converted(true.to_any(), 1);
        converted(false.to_any(), 0);
        converted(42.0.to_any(), 42);
        converted((-0.0).to_any(), 0);
        converted(BigInt::from(-7i64).to_any(), -7);
        for (text, expected) in [
            ("", 0),
            (" ", 0),
            (" +0012 ", 12),
            ("-7", -7),
            ("0xFF", 255),
            ("0O17", 15),
            ("0b101", 5),
        ] {
            converted(String::from_utf8(text).into(), expected);
        }
        let n = 2f64.powi(100);
        assert_eq!(
            n.to_any().bigint(),
            BigInt::from_integral(n.into()).unwrap().to_any()
        );
    }

    #[test]
    fn invalid_primitives() {
        for value in [Nullish::Null.to_any(), Nullish::Undefined.to_any()] {
            assert_throws(|| value.bigint(), error::unexpected_type());
        }
        for value in [
            1.5.to_any(),
            f64::NAN.to_any(),
            f64::INFINITY.to_any(),
            f64::NEG_INFINITY.to_any(),
        ] {
            assert_throws(|| value.bigint(), error::number_to_bigint());
        }
        for text in ["1.0", "1e3", "1n", "0x", "-0x1", "1_000", "+", "x"] {
            assert_throws(
                || crate::vm::unstable::string_any(text).bigint(),
                error::string_to_bigint(),
            );
        }
    }

    #[test]
    fn containers() {
        converted([].to_array().to_any(), 0);
        converted([7.0.to_any()].to_array().to_any(), 7);
        assert_throws(
            || [1.0.to_any(), 2.0.to_any()].to_array().to_any().bigint(),
            error::string_to_bigint(),
        );
        assert_throws(
            || [].to_object().to_any().bigint(),
            error::string_to_bigint(),
        );
    }
}
