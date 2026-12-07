//! One `From<X> for Unpacked` per payload type, written by hand on
//! purpose; `try_from.rs` holds the matching `TryFrom<Any> for X`.
//!
//! A sealed helper trait (`nanvm/lib/AGENTS.md` §2.1, rung 1) carrying each
//! type's variant can derive only the `From` half: with a `Sealed`
//! supertrait, `impl<T: Variant> From<T> for Unpacked` compiles,
//! but `impl<T: Variant> TryFrom<Any> for T` breaks the orphan rule
//! (E0210), so each type keeps a concrete `TryFrom`. Every type would then
//! carry a `Variant` impl (its wrap and its unwrap) and a `TryFrom` that
//! delegates to it, which is longer than these impls and removes no
//! per-type code; a `build.rs` table (rung 2) is machinery for eight rows.
//! So the duplication stays (rung 3). Each impl names its variant, and the
//! payload type fixes which variant it can be, so a mismatch does not
//! compile.
//!
//! `f64` is not a payload: it enters `Unpacked::Number` through `Number`'s
//! canonicalizing conversion, and nothing comes back out as `f64`, so it has a
//! `From` and no `TryFrom`.

use crate::vm::{Array, BigInt, Function, Number, Object, String, Unpacked, nullish::Nullish};

impl From<Nullish> for Unpacked {
    fn from(value: Nullish) -> Self {
        Unpacked::Nullish(value)
    }
}

impl From<bool> for Unpacked {
    fn from(value: bool) -> Self {
        Unpacked::Boolean(value)
    }
}
impl From<Number> for Unpacked {
    fn from(value: Number) -> Self {
        Unpacked::Number(value)
    }
}

impl From<f64> for Unpacked {
    fn from(value: f64) -> Self {
        Unpacked::Number(value.into())
    }
}

impl From<String> for Unpacked {
    fn from(value: String) -> Self {
        Unpacked::String(value)
    }
}

impl From<BigInt> for Unpacked {
    fn from(value: BigInt) -> Self {
        Unpacked::BigInt(value)
    }
}

impl From<Object> for Unpacked {
    fn from(value: Object) -> Self {
        Unpacked::Object(value)
    }
}

impl From<Array> for Unpacked {
    fn from(value: Array) -> Self {
        Unpacked::Array(value)
    }
}

impl From<Function> for Unpacked {
    fn from(value: Function) -> Self {
        Unpacked::Function(value)
    }
}
