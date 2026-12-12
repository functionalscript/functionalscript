mod any;
mod array;
mod bigint;
mod bigint_coercion;
mod boolean_coercion;
mod container_fmt;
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
mod string;
mod string_coercion;
mod string_numeric_literal;
mod throw;
mod unpacked;
pub mod unstable;

pub use crate::vm::{
    any::{Any, Constructor, JsonError, to_any::ToAny},
    array::{Array, to_array::ToArray},
    bigint::BigInt,
    function::Function,
    internal::{IComplex, IContainer, IFunction, IStaticFunction, IVm, StaticCode},
    iterator_record::IteratorRecord,
    lambda::{OptionLambda, OptionPropertyLambda, PropertyLambda},
    nullish::Nullish,
    number::Number,
    object::{Object, property::Property, to_object::ToObject},
    object_spread::ObjectSpread,
    string::{String, to_string::ToString},
    throw::catch_throw,
    unpacked::Unpacked,
};

/// The runtime as a value, `runtime::<A>()`: what whoever runs compiled
/// modules builds once and hands each as its parameter
/// (`fjs/js/runtime/README.md`, "How NaNVM finds it").
pub use crate::vm::runtime::compiled::runtime;

pub(crate) use crate::vm::{impls::ContainerWrapper, throw::throw};

#[cfg(test)]
mod test {
    pub(super) mod deep;
    pub(super) mod function;

    use crate::vm::ToAny;

    use super::*;

    /// Check both the throw and its payload. On aborting targets there is
    /// no unwind boundary, so run only the successful cases there.
    #[track_caller]
    pub(super) fn assert_throws<T>(f: impl FnOnce() -> T, expected: Any<crate::naive::Naive>) {
        if cfg!(panic = "unwind") {
            match catch_throw(f) {
                Err(e) => assert_eq!(e, expected),
                Ok(_) => panic!("expected a VM throw: {expected:?}"),
            }
        }
    }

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
