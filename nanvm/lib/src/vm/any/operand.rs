//! A borrowed primitive stays with its owner. A conversion method on an
//! object can return a new value, which lives until the operator finishes.

use crate::vm::{
    Any, BigInt, Number, Ref, String, ToAny, ViewAny, bigint_coercion, error, number_coercion,
    numeric::Numeric, numeric_coercion, primitive::Primitive,
    primitive_coercion::ToPrimitivePreferredType, throw,
};
use std::borrow::Cow;

impl ViewAny<'_> {
    /// The number hint used by arithmetic and comparisons. A function
    /// without source has no text. The operator decides whether it needs it.
    pub(super) fn primitive(&self) -> Option<Cow<'_, Any>> {
        match self.unpack_ref() {
            Ref::Array(_) | Ref::Object(_) => Some(Cow::Owned(
                self.convert_object(ToPrimitivePreferredType::Number).into(),
            )),
            Ref::Function(f) => f.source_text().map(|s| Cow::Owned(s.into())),
            _ => Some(Cow::Borrowed(self)),
        }
    }

    pub fn defined(self) -> Option<Self> {
        (!self.is_undefined()).then_some(self)
    }

    pub fn to_integer_or_infinity(self) -> f64 {
        self.to_number().to_integer_or_infinity().into()
    }

    pub(crate) fn as_text(&self) -> Cow<'_, String> {
        match self.unpack_ref() {
            Ref::String(s) => Cow::Borrowed(s),
            _ => Cow::Owned(self.string_value()),
        }
    }

    /// Preserve the observable conversions of [`Any::to_string_unused`]
    /// without keeping a copy of an array or its elements.
    pub(crate) fn to_string_unused(self) {
        match self.unpack_ref() {
            Ref::Function(_) | Ref::String(_) => (),
            Ref::Array(a) => crate::vm::Values::from(a)
                .iter()
                .for_each(ViewAny::to_string_unused),
            _ => {
                self.string_value();
            }
        }
    }

    pub fn to_number(self) -> Number {
        match self.unpack_ref() {
            Ref::Number(n) => n,
            Ref::Boolean(b) => b.into(),
            Ref::Nullish(n) => Primitive::Nullish(n).into_number(),
            Ref::String(s) => number_coercion::read_string(s),
            Ref::Function(_) => Number::NAN,
            Ref::BigInt(_) => throw(error::bigint_to_number()),
            Ref::Array(_) | Ref::Object(_) => self
                .convert_object(ToPrimitivePreferredType::Number)
                .into_number(),
        }
    }

    pub(super) fn to_numeric(self) -> Numeric {
        match self.unpack_ref() {
            Ref::BigInt(b) => Numeric::BigInt(b.clone()),
            Ref::Array(_) | Ref::Object(_) => {
                numeric_coercion::to_numeric(self.convert_object(ToPrimitivePreferredType::Number))
            }
            _ => Numeric::Number(self.to_number()),
        }
    }

    /// Explicit Number conversion, including the index of a computed key.
    pub fn number_value(self) -> Number {
        match self.unpack_ref() {
            Ref::BigInt(b) => b.to_number(),
            Ref::Array(_) | Ref::Object(_) => match self.to_numeric() {
                Numeric::Number(n) => n,
                Numeric::BigInt(b) => b.to_number(),
            },
            _ => self.to_number(),
        }
    }

    pub fn bigint(self) -> Any {
        match self.unpack_ref() {
            Ref::String(s) => bigint_coercion::read_string(s).to_any(),
            Ref::Array(_) | Ref::Object(_) => self
                .convert_object(ToPrimitivePreferredType::Number)
                .into_bigint()
                .to_any(),
            _ => self.to_any().bigint(),
        }
    }

    pub fn string_value(self) -> String {
        match self.unpack_ref() {
            Ref::Array(_) | Ref::Object(_) | Ref::Function(_) => self
                .convert_object(ToPrimitivePreferredType::String)
                .into_string(),
            Ref::BigInt(b) => String::from_utf8(&b.to_string()),
            _ => self.to_any().to_string(),
        }
    }

    pub(super) fn numeric_op(
        self,
        rhs: Self,
        op: impl FnOnce(Numeric, Numeric) -> Numeric,
        bigint: impl FnOnce(&BigInt, &BigInt) -> BigInt,
    ) -> Any {
        if let (Ref::BigInt(a), Ref::BigInt(b)) = (self.unpack_ref(), rhs.unpack_ref()) {
            return bigint(a, b).to_any();
        }
        op(self.to_numeric(), rhs.to_numeric()).into()
    }

    pub fn pow(self, rhs: Self) -> Any {
        self.numeric_op(rhs, Numeric::pow, BigInt::power)
    }

    pub fn unsigned_right_shift(self, rhs: Self) -> Any {
        self.numeric_op(rhs, Numeric::unsigned_right_shift, |_, _| {
            throw(error::bigint_unsigned_right_shift())
        })
    }

    pub fn bitwise_not(self) -> Any {
        match self.unpack_ref() {
            Ref::BigInt(b) => (-b - BigInt::from(1u64)).into(),
            _ => self.to_numeric().bitwise_not().into(),
        }
    }
}
