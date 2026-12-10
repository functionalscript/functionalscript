//! `String.prototype`'s member functions the VM answers natively: the table
//! `method` consults for a string receiver, and one adapter per built-in
//! reading the call's arguments into the typed method it calls, under
//! `vm/string/`. The contracts are `vm/string/README.md`'s. A name the
//! runtime defines — `startsWith`, `codePointAt`, `concat` — has no entry here: the
//! call step finds its body through the runtime value (`vm/runtime.rs`).

use super::descriptor::argument;
use super::method::{Method, ToAnyResult, index_or_minus_one};
use crate::vm::{Any, String, ToAny};

/// `String.prototype`'s.
pub(super) fn string() -> [(&'static str, Method); 22] {
    [
        ("at", legacy_adapter!(String, at)),
        ("charAt", legacy_adapter!(String, char_at)),
        ("charCodeAt", legacy_adapter!(String, char_code_at)),
        ("endsWith", legacy_adapter!(String, ends_with)),
        ("includes", legacy_adapter!(String, includes)),
        ("indexOf", legacy_adapter!(String, index_of)),
        ("isWellFormed", legacy_adapter!(String, is_well_formed)),
        ("lastIndexOf", legacy_adapter!(String, last_index_of)),
        ("padEnd", legacy_adapter!(String, pad_end)),
        ("padStart", legacy_adapter!(String, pad_start)),
        ("repeat", legacy_adapter!(String, repeat)),
        ("replace", legacy_adapter!(String, replace)),
        ("replaceAll", legacy_adapter!(String, replace_all)),
        ("slice", legacy_adapter!(String, slice)),
        ("split", legacy_adapter!(String, split)),
        ("substring", legacy_adapter!(String, substring)),
        ("toLowerCase", legacy_adapter!(String, to_lower_case)),
        ("toUpperCase", legacy_adapter!(String, to_upper_case)),
        ("toWellFormed", legacy_adapter!(String, to_well_formed)),
        ("trim", legacy_adapter!(String, trim)),
        ("trimEnd", legacy_adapter!(String, trim_end)),
        ("trimStart", legacy_adapter!(String, trim_start)),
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
