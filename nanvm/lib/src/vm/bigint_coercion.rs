use crate::vm::{
    Any, BigInt, error, primitive::Primitive, string_numeric_literal::string_to_bigint,
};

impl Primitive {
    /// The explicit BigInt operator accepts integral numbers as well as the
    /// primitives accepted by abstract ToBigInt.
    #[inline]
    pub(crate) fn into_bigint(self) -> Result<BigInt, Any> {
        match self {
            Self::Nullish(_) => Err(error::unexpected_type()),
            Self::Boolean(value) => Ok(u64::from(value).into()),
            Self::Number(value) => BigInt::from_integral(value).ok_or_else(error::number_to_bigint),
            Self::String(value) => {
                let text: std::string::String = value.into();
                string_to_bigint(&text)?.ok_or_else(error::string_to_bigint)
            }
            Self::BigInt(value) => Ok(value),
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, BigInt, Nullish, ToAny, ToArray, ToObject};

    fn converted(value: Any, expected: i64) {
        assert_eq!(value.bigint().unwrap(), BigInt::from(expected).to_any());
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
            converted(crate::vm::String::from_utf8(text).into(), expected);
        }
        let n = 2f64.powi(100);
        assert_eq!(
            n.to_any().bigint().unwrap(),
            BigInt::from_integral(n.into()).unwrap().to_any()
        );
    }

    #[test]
    fn invalid_primitives() {
        for value in [
            Nullish::Null.to_any(),
            Nullish::Undefined.to_any(),
            1.5.to_any(),
            f64::NAN.to_any(),
            f64::INFINITY.to_any(),
            f64::NEG_INFINITY.to_any(),
        ] {
            assert!(Any::bigint(value).is_err());
        }
        for text in ["1.0", "1e3", "1n", "0x", "-0x1", "1_000", "+", "x"] {
            assert!(crate::vm::unstable::string_any(text).bigint().is_err());
        }
    }

    #[test]
    fn containers() {
        converted([].to_array().to_any(), 0);
        converted([7.0.to_any()].to_array().to_any(), 7);
        assert!(
            [1.0.to_any(), 2.0.to_any()]
                .to_array()
                .to_any()
                .bigint()
                .is_err()
        );
        assert!(Any::bigint([].to_object().to_any()).is_err());
    }
}
