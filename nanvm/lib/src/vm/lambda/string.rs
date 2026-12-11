//! `String.prototype`'s member functions the VM answers natively: the table
//! `method` consults for a string receiver, and one adapter per built-in
//! reading the call's arguments into the typed method it calls, under
//! `vm/string/`. The contracts are `vm/string/README.md`'s. A name the
//! runtime defines — `startsWith`, `codePointAt`, `concat` — has no entry here: the
//! call step finds its body through the runtime value (`vm/runtime.rs`).

use super::descriptor::argument;
use super::method::{Method, ToAnyResult, call_typed, index_or_minus_one};
use crate::vm::{Any, String, ToAny};

/// `String.prototype`'s.
pub(super) fn string() -> [(&'static str, Method); 22] {
    [
        ("at", |r, a| call_typed(r, a, at)),
        ("charAt", |r, a| call_typed(r, a, char_at)),
        ("charCodeAt", |r, a| call_typed(r, a, char_code_at)),
        ("endsWith", |r, a| call_typed(r, a, ends_with)),
        ("includes", |r, a| call_typed(r, a, includes)),
        ("indexOf", |r, a| call_typed(r, a, index_of)),
        ("isWellFormed", |r, a| call_typed(r, a, is_well_formed)),
        ("lastIndexOf", |r, a| call_typed(r, a, last_index_of)),
        ("padEnd", |r, a| call_typed(r, a, pad_end)),
        ("padStart", |r, a| call_typed(r, a, pad_start)),
        ("repeat", |r, a| call_typed(r, a, repeat)),
        ("replace", |r, a| call_typed(r, a, replace)),
        ("replaceAll", |r, a| call_typed(r, a, replace_all)),
        ("slice", |r, a| call_typed(r, a, slice)),
        ("split", |r, a| call_typed(r, a, split)),
        ("substring", |r, a| call_typed(r, a, substring)),
        ("toLowerCase", |r, a| call_typed(r, a, to_lower_case)),
        ("toUpperCase", |r, a| call_typed(r, a, to_upper_case)),
        ("toWellFormed", |r, a| call_typed(r, a, to_well_formed)),
        ("trim", |r, a| call_typed(r, a, trim)),
        ("trimEnd", |r, a| call_typed(r, a, trim_end)),
        ("trimStart", |r, a| call_typed(r, a, trim_start)),
    ]
}

pub(super) fn at(s: String, args: &[Any]) -> Result<Any, Any> {
    s.at(argument(args, 0))
}

pub(super) fn char_at(s: String, args: &[Any]) -> Result<Any, Any> {
    s.char_at(argument(args, 0)).to_any_result()
}

pub(super) fn char_code_at(s: String, args: &[Any]) -> Result<Any, Any> {
    s.char_code_at(argument(args, 0)).to_any_result()
}

pub(super) fn is_well_formed(s: String, _: &[Any]) -> Result<Any, Any> {
    Ok(s.is_well_formed().to_any())
}

pub(super) fn to_well_formed(s: String, _: &[Any]) -> Result<Any, Any> {
    Ok(s.to_well_formed().to_any())
}

pub(super) fn to_lower_case(s: String, _: &[Any]) -> Result<Any, Any> {
    s.to_lower_case().to_any_result()
}

pub(super) fn to_upper_case(s: String, _: &[Any]) -> Result<Any, Any> {
    s.to_upper_case().to_any_result()
}

pub(super) fn includes(s: String, args: &[Any]) -> Result<Any, Any> {
    s.includes(argument(args, 0), argument(args, 1))
        .to_any_result()
}

pub(super) fn index_of(s: String, args: &[Any]) -> Result<Any, Any> {
    let found = s.index_of(argument(args, 0), argument(args, 1))?;
    Ok(index_or_minus_one(found))
}

pub(super) fn last_index_of(s: String, args: &[Any]) -> Result<Any, Any> {
    let found = s.last_index_of(argument(args, 0), argument(args, 1))?;
    Ok(index_or_minus_one(found))
}

pub(super) fn ends_with(s: String, args: &[Any]) -> Result<Any, Any> {
    s.ends_with(argument(args, 0), argument(args, 1))
        .to_any_result()
}

pub(super) fn slice(s: String, args: &[Any]) -> Result<Any, Any> {
    s.slice(argument(args, 0), argument(args, 1))
        .to_any_result()
}

pub(super) fn substring(s: String, args: &[Any]) -> Result<Any, Any> {
    s.substring(argument(args, 0), argument(args, 1))
        .to_any_result()
}

pub(super) fn repeat(s: String, args: &[Any]) -> Result<Any, Any> {
    s.repeat(argument(args, 0)).to_any_result()
}

pub(super) fn pad_start(s: String, args: &[Any]) -> Result<Any, Any> {
    s.pad(argument(args, 0), argument(args, 1), true)
        .to_any_result()
}

pub(super) fn pad_end(s: String, args: &[Any]) -> Result<Any, Any> {
    s.pad(argument(args, 0), argument(args, 1), false)
        .to_any_result()
}

pub(super) fn trim(s: String, _: &[Any]) -> Result<Any, Any> {
    Ok(s.trim(true, true).to_any())
}

pub(super) fn trim_start(s: String, _: &[Any]) -> Result<Any, Any> {
    Ok(s.trim(true, false).to_any())
}

pub(super) fn trim_end(s: String, _: &[Any]) -> Result<Any, Any> {
    Ok(s.trim(false, true).to_any())
}

pub(super) fn replace(s: String, args: &[Any]) -> Result<Any, Any> {
    s.replace(argument(args, 0), argument(args, 1))
        .to_any_result()
}

pub(super) fn replace_all(s: String, args: &[Any]) -> Result<Any, Any> {
    s.replace_all(argument(args, 0), argument(args, 1))
        .to_any_result()
}

pub(super) fn split(s: String, args: &[Any]) -> Result<Any, Any> {
    s.split(argument(args, 0), argument(args, 1))
        .to_any_result()
}
