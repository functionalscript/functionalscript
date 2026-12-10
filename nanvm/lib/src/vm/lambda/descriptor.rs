use crate::vm::{Any, Array, BigInt, Function, Number, Object, StaticString, String, error};

type MemberFn<T> = fn(T, &[Any]) -> Result<Any, Any>;

pub(super) fn argument(args: &[Any], index: usize) -> Any {
    args.get(index).cloned().unwrap_or_else(Any::undefined)
}

// The descriptor and bound-call types share the seven receiver categories.
macro_rules! receivers {
    ($( $variant:ident($ty:ty) => $slot:ident ),+) => {
        pub struct MemberFunction {
            pub(super) key: &'static StaticString,
            $(pub(super) $slot: Option<MemberFn<$ty>>),+
        }

        pub(crate) enum Bound {
            Property(Any),
            $($variant($ty, MemberFn<$ty>)),+
        }

        impl MemberFunction {
            pub(super) const fn empty(key: &'static StaticString) -> Self {
                Self { key, $($slot: None),+ }
            }

            pub(crate) fn bind(&self, receiver: Any) -> Result<Bound, Any> {
                if let Any::Object(object) = &receiver
                    && let Some(value) = object.own_property(&String::from_static(self.key)) {
                        return Ok(Bound::Property(value));
                }
                let bound = match receiver {
                    Any::Nullish(_) => return Err(error::nullish_to_object()),
                    $(Any::$variant(value) => self.$slot.map(|f| Bound::$variant(value, f))),+
                };
                Ok(bound.unwrap_or_else(|| Bound::Property(Any::undefined())))
            }
        }

        impl Bound {
            pub(super) fn call(self, args: &[Any]) -> Result<Any, Any> {
                match self {
                    Self::Property(callee) => callee.call_slice(args),
                    $(Self::$variant(value, f) => f(value, args)),+
                }
            }
        }
    };
}

receivers!(String(String) => string, Array(Array) => array, Number(Number) => number,
    Boolean(bool) => boolean, BigInt(BigInt) => bigint, Function(Function) => function, Object(Object) => object);

impl Bound {
    pub(crate) fn is_nullish(&self) -> bool {
        matches!(self, Self::Property(value) if value.is_nullish())
    }
}

pub(super) fn to_string<T: Into<Any>>(receiver: T, args: &[Any]) -> Result<Any, Any> {
    super::method::to_string_radix(receiver.into(), argument(args, 0))
}

/// Fixed argument lists borrow a stack array; spread lists lend their VM storage.
pub trait MemberArguments {
    fn with_arguments<R>(self, call: impl FnOnce(&[Any]) -> Result<R, Any>) -> Result<R, Any>;
}

impl<const N: usize> MemberArguments for [Any; N] {
    fn with_arguments<R>(self, call: impl FnOnce(&[Any]) -> Result<R, Any>) -> Result<R, Any> {
        call(&self)
    }
}

impl MemberArguments for Any {
    fn with_arguments<R>(self, call: impl FnOnce(&[Any]) -> Result<R, Any>) -> Result<R, Any> {
        Array::try_from(self)?.with_slice(call)
    }
}
