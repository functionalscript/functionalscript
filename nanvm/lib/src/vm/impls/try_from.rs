//! One `TryFrom<Any> for X` per payload type, the inverse of each
//! `From<X> for Any` in `from.rs`; why both stay hand-written is
//! there.

use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Array, BigInt, Function, Number, Object, String, error, nullish::Nullish},
};

impl TryFrom<Any> for Nullish {
    type Error = Any;
    fn try_from(value: Any) -> Result<Self, Self::Error> {
        let Any::Nullish(result) = value else {
            return Err(error::unexpected_type());
        };
        Ok(result)
    }
}

impl TryFrom<Any> for bool {
    type Error = Any;
    fn try_from(value: Any) -> Result<Self, Self::Error> {
        let Any::Boolean(result) = value else {
            return Err(error::unexpected_type());
        };
        Ok(result)
    }
}

impl TryFrom<Any> for Number {
    type Error = Any;
    fn try_from(value: Any) -> Result<Self, Self::Error> {
        let Any::Number(result) = value else {
            return Err(error::unexpected_type());
        };
        Ok(result)
    }
}

impl TryFrom<Any> for Array {
    type Error = Any;
    fn try_from(value: Any) -> Result<Self, Self::Error> {
        let Any::Array(result) = value else {
            return Err(error::unexpected_type());
        };
        Ok(result)
    }
}

/// An array of exactly `N` items as a fixed-size Rust array, to destructure:
/// `let [tag, value]: [Any; 2] = array.try_into()?`. An array of any other
/// length is handed back unchanged, as `Vec`'s conversion hands back the `Vec`.
impl<const N: usize> TryFrom<Array> for [Any; N] {
    type Error = Array;
    fn try_from(value: Array) -> Result<Self, Self::Error> {
        if value.length() as usize != N {
            return Err(value);
        }
        Ok(core::array::from_fn(|i| value.item(i as u32)))
    }
}

impl TryFrom<Any> for BigInt {
    type Error = Any;
    fn try_from(value: Any) -> Result<Self, Self::Error> {
        let Any::BigInt(result) = value else {
            return Err(error::unexpected_type());
        };
        Ok(result)
    }
}

impl TryFrom<Any> for Function {
    type Error = Any;
    fn try_from(value: Any) -> Result<Self, Self::Error> {
        let Any::Function(result) = value else {
            return Err(error::unexpected_type());
        };
        Ok(result)
    }
}

/// The function a value is, borrowed: what a call needs of its callee.
impl<'a> TryFrom<&'a Any> for &'a Function {
    type Error = Any;
    fn try_from(value: &'a Any) -> Result<Self, Self::Error> {
        let Any::Function(result) = value else {
            return Err(error::unexpected_type());
        };
        Ok(result)
    }
}

impl TryFrom<Any> for Object {
    type Error = Any;
    fn try_from(value: Any) -> Result<Self, Self::Error> {
        let Any::Object(result) = value else {
            return Err(error::unexpected_type());
        };
        Ok(result)
    }
}

impl TryFrom<Any> for String {
    type Error = Any;
    fn try_from(value: Any) -> Result<Self, Self::Error> {
        let Any::String(result) = value else {
            return Err(error::unexpected_type());
        };
        Ok(result)
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::{Any, Array, ToAny, ToArray};

    fn array<const N: usize>(items: [f64; N]) -> Array {
        items.map(|n| n.to_any()).to_array()
    }

    #[test]
    fn an_array_of_exactly_n_items_is_unpacked() {
        let [a, b]: [Any; 2] = array([1.0, 2.0]).try_into().unwrap();
        assert_eq!((a, b), (1.0.to_any(), 2.0.to_any()));
        let []: [Any; 0] = array([]).try_into().unwrap();
    }

    #[test]
    fn any_other_length_is_handed_back() {
        for items in [array([1.0]), array([1.0, 2.0, 3.0])] {
            let refused: Result<[Any; 2], _> = items.clone().try_into();
            assert_eq!(refused, Err(items));
        }
    }
}
