//! Each known member name has a descriptor with one function slot per receiver type.
//! An object's own property takes precedence, even when its value is undefined.
//! A live optional chain binds the member before evaluating the call arguments.

use crate::vm::{Any, Array, BigInt, Function, Number, Object, StaticString, String, error, throw};
use crate::vm::{Ref, View, ViewAny};

type MemberFn<T> = fn(View<'_, T>, &[Any]) -> Any;

pub(super) fn argument(args: &[Any], index: usize) -> ViewAny<'_> {
    Any::view_argument(args.into(), index)
}

pub struct MemberFunction {
    pub(super) key: &'static StaticString,
    pub(super) string: Option<MemberFn<String>>,
    pub(super) array: Option<MemberFn<Array>>,
    pub(super) number: Option<fn(Number, &[Any]) -> Any>,
    pub(super) boolean: Option<fn(bool, &[Any]) -> Any>,
    pub(super) bigint: Option<MemberFn<BigInt>>,
    pub(super) function: Option<MemberFn<Function>>,
    pub(super) object: Option<MemberFn<Object>>,
}

#[derive(Clone, Copy)]
pub(crate) enum Bound<'a> {
    Property(ViewAny<'a>),
    String(View<'a, String>, MemberFn<String>),
    Array(View<'a, Array>, MemberFn<Array>),
    Number(Number, fn(Number, &[Any]) -> Any),
    Boolean(bool, fn(bool, &[Any]) -> Any),
    BigInt(View<'a, BigInt>, MemberFn<BigInt>),
    Function(View<'a, Function>, MemberFn<Function>),
    Object(View<'a, Object>, MemberFn<Object>),
}

impl MemberFunction {
    pub(super) const fn empty(key: &'static StaticString) -> Self {
        Self {
            key,
            string: None,
            array: None,
            number: None,
            boolean: None,
            bigint: None,
            function: None,
            object: None,
        }
    }

    pub(crate) fn bind<'a>(&self, receiver: ViewAny<'a>) -> Bound<'a> {
        if let Some(object) = receiver.try_object()
            && let Some(value) = object.own_property(&String::from_static(self.key))
        {
            return Bound::Property(value);
        }
        let bound = match receiver.unpack_ref() {
            Ref::Nullish(_) => throw(error::nullish_to_object()),
            Ref::String(_) => self
                .string
                .map(|f| Bound::String(receiver.try_string().unwrap(), f)),
            Ref::Array(_) => self
                .array
                .map(|f| Bound::Array(receiver.try_array().unwrap(), f)),
            Ref::Number(value) => self.number.map(|f| Bound::Number(value, f)),
            Ref::Boolean(value) => self.boolean.map(|f| Bound::Boolean(value, f)),
            Ref::BigInt(_) => self
                .bigint
                .map(|f| Bound::BigInt(receiver.try_bigint().unwrap(), f)),
            Ref::Function(_) => self
                .function
                .map(|f| Bound::Function(receiver.try_function().unwrap(), f)),
            Ref::Object(_) => self
                .object
                .map(|f| Bound::Object(receiver.try_object().unwrap(), f)),
        };
        bound.unwrap_or(Bound::Property(crate::vm::view::UNDEFINED))
    }
}

impl Bound<'_> {
    pub(super) fn call(self, args: &[Any]) -> Any {
        match self {
            Self::Property(callee) => callee.call_args(args.into()),
            Self::String(value, f) => f(value, args),
            Self::Array(value, f) => f(value, args),
            Self::Number(value, f) => f(value, args),
            Self::Boolean(value, f) => f(value, args),
            Self::BigInt(value, f) => f(value, args),
            Self::Function(value, f) => f(value, args),
            Self::Object(value, f) => f(value, args),
        }
    }

    pub(crate) fn is_nullish(&self) -> bool {
        matches!(self, Self::Property(value) if value.is_nullish())
    }
}

pub(super) fn to_string<T: crate::vm::any::Shaped>(receiver: View<'_, T>, args: &[Any]) -> Any {
    super::method::to_string_radix(receiver.any(), argument(args, 0).to_any())
}

pub(super) fn scalar_to_string<T: Into<Any>>(receiver: T, args: &[Any]) -> Any {
    super::method::to_string_radix(receiver.into().view(), argument(args, 0).to_any())
}

/// Fixed argument lists borrow a stack array; spread lists lend their VM storage.
pub trait MemberArguments {
    fn with_arguments<R>(self, call: impl FnOnce(&[Any]) -> R) -> R;
}

impl<const N: usize> MemberArguments for [Any; N] {
    fn with_arguments<R>(self, call: impl FnOnce(&[Any]) -> R) -> R {
        call(&self)
    }
}

impl MemberArguments for Any {
    fn with_arguments<R>(self, call: impl FnOnce(&[Any]) -> R) -> R {
        Array::try_from(self)
            .unwrap_or_else(|e| throw(e))
            .with_slice(call)
    }
}
