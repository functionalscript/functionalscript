use crate::vm::{Any, BigInt, Number, String, nullish::Nullish};

/// <https://developer.mozilla.org/en-US/docs/Glossary/Primitive>
/// The nullish, boolean, number, string and bigint variants of `Any`.
#[allow(dead_code)]
#[derive(Clone, PartialEq)]
pub enum Primitive {
    Nullish(Nullish),
    Boolean(bool),
    Number(Number),
    String(String),
    BigInt(BigInt),
}

impl From<Primitive> for Any {
    fn from(value: Primitive) -> Self {
        match value {
            Primitive::Nullish(n) => Any::Nullish(n),
            Primitive::Boolean(b) => Any::Boolean(b),
            Primitive::Number(n) => Any::Number(n),
            Primitive::String(s) => Any::String(s),
            Primitive::BigInt(i) => Any::BigInt(i),
        }
    }
}

/// Extracts a primitive or returns the original heap object, array, or function.
impl TryFrom<Any> for Primitive {
    type Error = Any;

    fn try_from(value: Any) -> Result<Self, Self::Error> {
        match value {
            Any::Nullish(n) => Ok(Primitive::Nullish(n)),
            Any::Boolean(b) => Ok(Primitive::Boolean(b)),
            Any::Number(n) => Ok(Primitive::Number(n)),
            Any::String(s) => Ok(Primitive::String(s)),
            Any::BigInt(i) => Ok(Primitive::BigInt(i)),
            v @ (Any::Object(_) | Any::Array(_) | Any::Function(_)) => Err(v),
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, BigInt, Number, ToArray, nullish::Nullish, primitive::Primitive};

    #[test]
    fn eq() {
        let s = Primitive::String(crate::vm::String::from_utf8("x"));
        assert_eq!(s, s.clone());
        assert_ne!(s, Primitive::String(crate::vm::String::from_utf8("y")));
        assert_eq!(
            Primitive::Number(Number::from(1.0)),
            Primitive::Number(Number::from(1.0))
        );
        assert_ne!(
            Primitive::Nullish(Nullish::Null),
            Primitive::Nullish(Nullish::Undefined)
        );
        assert_ne!(
            Primitive::Boolean(true),
            Primitive::Number(Number::from(1.0))
        );
    }

    #[test]
    fn debug() {
        assert_eq!(
            format!("{:?}", Primitive::String(crate::vm::String::from_utf8("x"))),
            "\"x\""
        );
        assert_eq!(format!("{:?}", Primitive::Boolean(true)), "true");
        assert_eq!(format!("{:?}", Primitive::Nullish(Nullish::Null)), "Null");
    }

    /// Each primitive comes back from `Any` as itself; an array, as an
    /// object or a function would, comes back unchanged as the error.
    #[test]
    fn try_from_any() {
        let bi: BigInt = 7i64.into();
        for p in [
            Primitive::Nullish(Nullish::Undefined),
            Primitive::Boolean(false),
            Primitive::Number(Number::from(2.5)),
            Primitive::String(crate::vm::String::from_utf8("x")),
            Primitive::BigInt(bi),
        ] {
            assert_eq!(Primitive::try_from(Any::from(p.clone())), Ok(p));
        }
        let a = Any::Array([].to_array());
        assert_eq!(Primitive::try_from(a.clone()), Err(a));
    }
}
