//! Each known member name has a descriptor with one function slot per receiver type.
//! An object's own property takes precedence, even when its value is undefined.
//! A live optional chain binds the member before evaluating the call arguments.

use crate::vm::Ref;
use crate::vm::{Any, Array, BigInt, Function, Number, Object, StaticString, String, error, throw};

type MemberFn<T> = fn(T, &[Any]) -> Any;

pub(super) fn argument(args: &[Any], index: usize) -> Any {
    args.get(index).cloned().unwrap_or_else(Any::undefined)
}

pub struct MemberFunction {
    pub(super) key: &'static StaticString,
    pub(super) string: Option<MemberFn<String>>,
    pub(super) array: Option<MemberFn<Array>>,
    pub(super) number: Option<MemberFn<Number>>,
    pub(super) boolean: Option<MemberFn<bool>>,
    pub(super) bigint: Option<MemberFn<BigInt>>,
    pub(super) function: Option<MemberFn<Function>>,
    pub(super) object: Option<MemberFn<Object>>,
}

pub(crate) enum Bound {
    Property(Any),
    String(String, MemberFn<String>),
    Array(Array, MemberFn<Array>),
    Number(Number, MemberFn<Number>),
    Boolean(bool, MemberFn<bool>),
    BigInt(BigInt, MemberFn<BigInt>),
    Function(Function, MemberFn<Function>),
    Object(Object, MemberFn<Object>),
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

    pub(crate) fn bind(&self, receiver: Any) -> Bound {
        if let Ref::Object(object) = receiver.unpack_ref()
            && let Some(value) = object.own_property(&String::from_static(self.key))
        {
            return Bound::Property(value);
        }
        let bound = match receiver.unpack_ref() {
            Ref::Nullish(_) => throw(error::nullish_to_object()),
            Ref::String(_) => self.string.map(|f| Bound::String(receiver.cast(), f)),
            Ref::Array(_) => self.array.map(|f| Bound::Array(receiver.cast(), f)),
            Ref::Number(value) => self.number.map(|f| Bound::Number(value, f)),
            Ref::Boolean(value) => self.boolean.map(|f| Bound::Boolean(value, f)),
            Ref::BigInt(_) => self.bigint.map(|f| Bound::BigInt(receiver.cast(), f)),
            Ref::Function(_) => self.function.map(|f| Bound::Function(receiver.cast(), f)),
            Ref::Object(_) => self.object.map(|f| Bound::Object(receiver.cast(), f)),
        };
        bound.unwrap_or_else(|| Bound::Property(Any::undefined()))
    }
}

impl Bound {
    pub(super) fn call(self, args: &[Any]) -> Any {
        match self {
            Self::Property(callee) => callee.view().call_args(args.into()),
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

pub(super) fn to_string<T: Into<Any>>(receiver: T, args: &[Any]) -> Any {
    super::method::to_string_radix(receiver.into(), argument(args, 0))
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
