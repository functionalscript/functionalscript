use crate::vm::{Any, numeric::Numeric, primitive::Primitive};

/// `ToNumeric` of a value already known to be primitive: a `BigInt` stays one,
/// and everything else is its `ToNumber`.
/// <https://tc39.es/ecma262/#sec-tonumeric>
pub fn to_numeric(p: Primitive) -> Result<Numeric, Any> {
    // 2. If primValue is a BigInt, return primValue.
    // 3. Return ? ToNumber(primValue).
    Ok(match p {
        Primitive::BigInt(bi) => Numeric::BigInt(bi),
        p => Numeric::Number(p.into_number()?),
    })
}

#[cfg(test)]
mod test {
    use crate::vm::{
        BigInt, Number, nullish::Nullish, numeric::Numeric, numeric_coercion::to_numeric,
        primitive::Primitive,
    };

    fn number(p: Primitive) -> Number {
        let Ok(Numeric::Number(n)) = to_numeric(p) else {
            panic!("not a number");
        };
        n
    }

    #[test]
    fn nullish() {
        assert_eq!(number(Primitive::Nullish(Nullish::Null)), 0.into());
        assert!(number(Primitive::Nullish(Nullish::Undefined)).is_nan());
    }

    #[test]
    fn boolean() {
        assert_eq!(number(Primitive::Boolean(true)), 1.into());
        assert_eq!(number(Primitive::Boolean(false)), 0.into());
    }

    #[test]
    fn number_is_itself() {
        assert_eq!(number(Primitive::Number(Number::from(-2.5))), (-2.5).into());
    }

    #[test]
    fn string() {
        assert_eq!(
            number(Primitive::String(crate::vm::String::from_utf8(" 0x10 "))),
            16.into()
        );
        assert!(number(Primitive::String(crate::vm::String::from_utf8("1n"))).is_nan());
    }

    /// A `BigInt` is not converted, so it never throws the `TypeError`
    /// `ToNumber` of a `BigInt` would.
    #[test]
    fn bigint_stays_bigint() {
        let bi: BigInt = 7i64.into();
        assert!(matches!(
            to_numeric(Primitive::BigInt(bi.clone())),
            Ok(Numeric::BigInt(r)) if r == bi
        ));
    }
}
