use crate::vm::{Any, BigInt, Number, String, Unpacked, nullish::Nullish};

/// <https://developer.mozilla.org/en-US/docs/Glossary/Primitive>
/// A primitive value is a subset of Unpacked that excludes Object, Array, and Function.
///
/// Formatting delegates to `Unpacked` so all three types display values the same way.
#[allow(dead_code)]
#[derive(Clone, PartialEq)]
pub enum Primitive {
    Nullish(Nullish),
    Boolean(bool),
    Number(Number),
    String(String),
    BigInt(BigInt),
}

impl From<Primitive> for Unpacked {
    fn from(value: Primitive) -> Self {
        match value {
            Primitive::Nullish(n) => Unpacked::Nullish(n),
            Primitive::Boolean(b) => Unpacked::Boolean(b),
            Primitive::Number(n) => Unpacked::Number(n),
            Primitive::String(s) => Unpacked::String(s),
            Primitive::BigInt(i) => Unpacked::BigInt(i),
        }
    }
}

/// The inverse of `From<Primitive> for Unpacked`: an object, an array
/// or a function is not a primitive and comes back unchanged.
impl TryFrom<Unpacked> for Primitive {
    type Error = Unpacked;

    fn try_from(value: Unpacked) -> Result<Self, Self::Error> {
        match value {
            Unpacked::Nullish(n) => Ok(Primitive::Nullish(n)),
            Unpacked::Boolean(b) => Ok(Primitive::Boolean(b)),
            Unpacked::Number(n) => Ok(Primitive::Number(n)),
            Unpacked::String(s) => Ok(Primitive::String(s)),
            Unpacked::BigInt(i) => Ok(Primitive::BigInt(i)),
            v @ (Unpacked::Object(_) | Unpacked::Array(_) | Unpacked::Function(_)) => Err(v),
        }
    }
}

impl From<Primitive> for Any {
    fn from(value: Primitive) -> Self {
        Unpacked::from(value).into()
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{BigInt, Number, ToArray, Unpacked, nullish::Nullish, primitive::Primitive};

    #[test]
    fn eq() {
        let s = Primitive::String("x".into());
        assert_eq!(s, s.clone());
        assert_ne!(s, Primitive::String("y".into()));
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
        assert_eq!(format!("{:?}", Primitive::String("x".into())), "\"x\"");
        assert_eq!(format!("{:?}", Primitive::Boolean(true)), "true");
        assert_eq!(format!("{:?}", Primitive::Nullish(Nullish::Null)), "Null");
    }

    /// Each primitive comes back from `Unpacked` as itself; an array, as an
    /// object or a function would, comes back unchanged as the error.
    #[test]
    fn try_from_unpacked() {
        let bi: BigInt = 7i64.into();
        for p in [
            Primitive::Nullish(Nullish::Undefined),
            Primitive::Boolean(false),
            Primitive::Number(Number::from(2.5)),
            Primitive::String("x".into()),
            Primitive::BigInt(bi),
        ] {
            assert_eq!(Primitive::try_from(Unpacked::from(p.clone())), Ok(p));
        }
        let a = Unpacked::Array([].to_array());
        assert_eq!(Primitive::try_from(a.clone()), Err(a));
    }
}
