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
mod index;
mod internal;
mod iterator_record;
#[path = "gen.known_strings.rs"]
pub mod known_strings;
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
mod runtime;
mod static_value;
mod storage;
mod string;
mod string_coercion;
mod string_numeric_literal;
mod throw;
pub mod unstable;
mod view;

pub use crate::vm::{
    any::{Any, Constructor, JsonError, Ref, to_any::ToAny},
    array::{Array, to_array::ToArray},
    bigint::BigInt,
    function::{CaptureFrame, Function, GroupEntry, StaticCode, Values},
    index::Index,
    internal::{IComplex, IContainer},
    iterator_record::IteratorRecord,
    lambda::{
        KnownProperty, MemberArguments, MemberFunction, OptionLambda, OptionPropertyLambda,
        PropertyLambda, member_functions,
    },
    nullish::Nullish,
    number::Number,
    object::{Object, OwnEntries, property::Property, to_object::ToObject},
    object_spread::ObjectSpread,
    static_value::{
        StaticAny, StaticArray, StaticBigInt, StaticFunction, StaticObject, StaticString, ascii,
        bigint, utf16,
    },
    string::{String, to_string::ToString},
    throw::catch_throw,
    view::{
        View, ViewAny, ViewAny as VAny, ViewArray, ViewBigInt, ViewFunction, ViewObject, ViewString,
    },
};

/// The whole runtime as a value, for this crate's tests: a compiled module
/// builds its own, pruned to its uses
/// (`fjs/js/runtime/README.md`, "How NaNVM finds it").
#[cfg(test)]
pub use crate::vm::runtime::compiled::runtime;

/// A compiled module, and its export object read through the runtime value.
pub use crate::vm::runtime::{Module, exports};

#[cfg(all(target_arch = "wasm32", panic = "abort"))]
pub use crate::vm::throw::install_throw_handler;
pub(crate) use crate::vm::{impls::ContainerWrapper, throw::throw};

#[cfg(test)]
mod test {
    pub(super) mod deep;
    pub(super) mod function;

    /// An aborting build cannot resume a test after a throw.
    #[track_caller]
    pub(super) fn assert_throws<T>(f: impl FnOnce() -> T, expected: super::Any) {
        if cfg!(panic = "unwind") {
            match super::catch_throw(f) {
                Err(e) => assert_eq!(e, expected),
                Ok(_) => panic!("expected a VM throw: {expected:?}"),
            }
        }
    }
}
