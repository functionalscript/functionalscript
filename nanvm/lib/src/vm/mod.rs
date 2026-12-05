mod any;
mod array;
mod bigint;
mod bigint_coercion;
mod boolean_coercion;
pub(crate) mod container_fmt;
mod dispatch;
mod ecma_whitespace;
mod error;
mod function;
mod impls;
mod internal;
mod iterator_record;
mod lambda;
mod member_access;
mod nullish;
mod number;
mod number_coercion;
mod numeric;
mod numeric_coercion;
mod object;
mod object_spread;
mod position;
mod primitive;
mod primitive_coercion;
mod primitive_dispatch;
mod runtime;
mod static_value;
mod string;
mod string_coercion;
mod string_numeric_literal;
mod unpacked;
pub mod unstable;

pub use crate::vm::{
    any::{Any, Constructor, JsonError, to_any::ToAny},
    array::{Array, to_array::ToArray},
    bigint::BigInt,
    function::Function,
    internal::{
        GroupEntry, HostCode, IComplex, IContainer, IFunction, IObject, IStaticFunction, IVm,
        StaticCode,
    },
    iterator_record::IteratorRecord,
    lambda::{OptionLambda, OptionPropertyLambda, PropertyLambda},
    nullish::Nullish,
    number::Number,
    object::{Object, property::Property, to_object::ToObject},
    object_spread::ObjectSpread,
    static_value::{
        IStaticVm, StaticAny, StaticArray, StaticBigInt, StaticFunction, StaticObject,
        StaticString, ascii, bigint, utf16,
    },
    string::{String, to_string::ToString},
    unpacked::Unpacked,
};

/// The whole runtime as a value, for this crate's tests: a compiled module
/// builds its own, pruned to its uses
/// (`fjs/js/runtime/README.md`, "How NaNVM finds it").
#[cfg(test)]
pub use crate::vm::runtime::compiled::runtime;

/// A compiled module, and its export object read through the runtime value.
pub use crate::vm::runtime::{Module, exports};

pub(crate) use crate::vm::impls::ContainerWrapper;

#[cfg(test)]
mod test {
    pub(super) mod deep;
    pub(super) mod function;

    use crate::vm::ToAny;

    use super::*;

    /// Compiles only: `Any<A>` is `PartialEq` for a generic VM. The two
    /// sides differ, a value and its clone, so clippy's `eq_op` does not
    /// read the comparison as a tautology under `--all-targets`.
    fn _eq_test<A: IVm>() {
        let x: Any<A> = Number::from(0.5).to_any();
        assert_eq!(x.clone(), x);
    }

    fn _any_test<A: IVm>() {
        let x: Any<A> = Number::from(0.5).to_any();
        let _: Number = x.try_into().unwrap();
    }
}
