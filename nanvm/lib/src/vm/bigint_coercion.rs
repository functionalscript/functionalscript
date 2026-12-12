use crate::vm::{
    BigInt, Function, IVm, Number, String, error, nullish::Nullish,
    primitive_coercion::ToPrimitivePreferredType, primitive_dispatch::PrimitiveDispatch,
    string_numeric_literal::string_to_bigint, throw,
};

/// The explicit BigInt operator accepts integral numbers as well as the
/// primitives accepted by abstract ToBigInt. Containers use the number hint.
pub(crate) struct BigIntCoercion;

impl<A: IVm> PrimitiveDispatch<A> for BigIntCoercion {
    type Output = BigInt<A>;
    const PREFERRED: ToPrimitivePreferredType = ToPrimitivePreferredType::Number;

    fn nullish(self, _: Nullish) -> BigInt<A> {
        throw::<A>(error::unexpected_type())
    }

    fn bool(self, v: bool) -> BigInt<A> {
        u64::from(v).into()
    }

    fn number(self, v: Number) -> BigInt<A> {
        BigInt::from_integral(v).unwrap_or_else(|| throw::<A>(error::number_to_bigint()))
    }

    fn string(self, v: String<A>) -> BigInt<A> {
        let text: std::string::String = v.into();
        string_to_bigint(&text).unwrap_or_else(|| throw::<A>(error::string_to_bigint()))
    }

    fn bigint(self, v: BigInt<A>) -> BigInt<A> {
        v
    }

    fn function(self, _: Function<A>) -> BigInt<A> {
        // Function source cannot be a StringIntegerLiteral.
        throw::<A>(error::string_to_bigint())
    }
}

#[cfg(test)]
mod tests {
    use crate::{
        naive::Naive,
        vm::{Any, BigInt, Nullish, ToAny, ToArray, ToObject, error, test::assert_throws},
    };

    fn converted(value: Any<Naive>, expected: i64) {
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
            converted(text.into(), expected);
        }
        let n = 2f64.powi(100);
        assert_eq!(
            n.to_any().bigint(),
            BigInt::<Naive>::from_integral(n.into()).unwrap().to_any()
        );
    }

    #[test]
    fn invalid_primitives() {
        for value in [Nullish::Null, Nullish::Undefined] {
            assert_throws(
                || value.to_any::<Naive>().bigint(),
                error::unexpected_type(),
            );
        }
        for value in [1.5, f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert_throws(
                || value.to_any::<Naive>().bigint(),
                error::number_to_bigint(),
            );
        }
        for text in ["1.0", "1e3", "1n", "0x", "-0x1", "1_000", "+", "x"] {
            assert_throws(
                || Any::<Naive>::from(text).bigint(),
                error::string_to_bigint(),
            );
        }
    }

    #[test]
    fn containers() {
        converted([].to_array().to_any(), 0);
        converted([7.0.to_any()].to_array().to_any(), 7);
        let pair = [1.0.to_any::<Naive>(), 2.0.to_any()].to_array().to_any();
        assert_throws(|| pair.bigint(), error::string_to_bigint());
        assert_throws(
            || Any::<Naive>::bigint([].to_object().to_any()),
            error::string_to_bigint(),
        );
    }
}
