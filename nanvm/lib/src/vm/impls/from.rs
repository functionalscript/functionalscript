//! One `From<X> for Any` per payload type, written by hand on
//! purpose; `try_from.rs` holds the matching `TryFrom<Any> for X`.
//!
//! A sealed helper trait (`nanvm/lib/AGENTS.md` §2.1, rung 1) carrying each
//! type's variant can derive only the `From` half: with a `Sealed`
//! supertrait, `impl<T: Variant> From<T> for Any` compiles,
//! but `impl<T: Variant> TryFrom<Any> for T` breaks the orphan rule
//! (E0210), so each type keeps a concrete `TryFrom`. Every type would then
//! carry a `Variant` impl (its wrap and its unwrap) and a `TryFrom` that
//! delegates to it, which is longer than these impls and removes no
//! per-type code; a `build.rs` table (rung 2) is machinery for eight rows.
//! So the duplication stays (rung 3). Each impl names its variant, and the
//! payload type fixes which variant it can be, so a mismatch does not
//! compile.
//!
//! `f64` is not a payload: it enters `Any::Number` through `Number`'s
//! canonicalizing conversion, and nothing comes back out as `f64`, so it has a
//! `From` and no `TryFrom`.

use crate::vm::{
    Any, Array, BigInt, Function, Number, Object, StaticAny, String,
    internal::value::{Internal, Type},
    nullish::Nullish,
};

impl From<Nullish> for Any {
    #[inline]
    fn from(value: Nullish) -> Self {
        StaticAny::nullish(value).load()
    }
}

impl From<bool> for Any {
    #[inline]
    fn from(value: bool) -> Self {
        StaticAny::boolean(value).load()
    }
}
impl From<Number> for Any {
    #[inline]
    fn from(value: Number) -> Self {
        // SAFETY: a scalar is a valid value that is not counted.
        unsafe { Any::from_internal(Internal::scalar(Type::Number, f64::from(value).to_bits())) }
    }
}

impl From<f64> for Any {
    #[inline]
    fn from(value: f64) -> Self {
        Number::from(value).into()
    }
}

impl From<String> for Any {
    #[inline]
    fn from(value: String) -> Self {
        Any::from_typed(value)
    }
}

impl From<BigInt> for Any {
    #[inline]
    fn from(value: BigInt) -> Self {
        Any::from_typed(value)
    }
}

impl From<Object> for Any {
    #[inline]
    fn from(value: Object) -> Self {
        Any::from_typed(value)
    }
}

impl From<Array> for Any {
    #[inline]
    fn from(value: Array) -> Self {
        Any::from_typed(value)
    }
}

impl From<Function> for Any {
    #[inline]
    fn from(value: Function) -> Self {
        Any::from_typed(value)
    }
}
