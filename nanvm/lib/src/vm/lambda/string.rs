//! `String.prototype`'s member functions the VM answers natively: the table
//! `method` consults for a string receiver, and one adapter per built-in
//! reading the call's arguments into the typed method it calls, under
//! `vm/string/`. The contracts are `vm/string/README.md`'s. A name the
//! runtime defines — `startsWith`, `codePointAt`, `concat` — has no entry here: the
//! call step finds its body through the runtime value (`vm/runtime.rs`).

use super::method::{Method, ToAnyResult, index_or_minus_one};
use crate::vm::{Any, Array, String, ToAny};

/// `String.prototype`'s.
pub(super) fn string() -> [(&'static str, Method); 22] {
    [
        ("at", at),
        ("charAt", char_at),
        ("charCodeAt", char_code_at),
        ("endsWith", ends_with),
        ("includes", includes),
        ("indexOf", index_of),
        ("isWellFormed", is_well_formed),
        ("lastIndexOf", last_index_of),
        ("padEnd", pad_end),
        ("padStart", pad_start),
        ("repeat", repeat),
        ("replace", replace),
        ("replaceAll", replace_all),
        ("slice", slice),
        ("split", split),
        ("substring", substring),
        ("toLowerCase", to_lower_case),
        ("toUpperCase", to_upper_case),
        ("toWellFormed", to_well_formed),
        ("trim", trim),
        ("trimEnd", trim_end),
        ("trimStart", trim_start),
    ]
}

pub(super) fn at(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?.at(args.argument(0))
}

pub(super) fn char_at(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .char_at(args.argument(0))
        .to_any_result()
}

pub(super) fn char_code_at(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .char_code_at(args.argument(0))
        .to_any_result()
}

pub(super) fn is_well_formed(s: Any, _: Array) -> Result<Any, Any> {
    Ok(String::try_from(s)?.is_well_formed().to_any())
}

pub(super) fn to_well_formed(s: Any, _: Array) -> Result<Any, Any> {
    Ok(String::try_from(s)?.to_well_formed().to_any())
}

pub(super) fn to_lower_case(s: Any, _: Array) -> Result<Any, Any> {
    String::try_from(s)?.to_lower_case().to_any_result()
}

pub(super) fn to_upper_case(s: Any, _: Array) -> Result<Any, Any> {
    String::try_from(s)?.to_upper_case().to_any_result()
}

pub(super) fn includes(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .includes(args.argument(0), args.argument(1))
        .to_any_result()
}

pub(super) fn index_of(s: Any, args: Array) -> Result<Any, Any> {
    let found = String::try_from(s)?.index_of(args.argument(0), args.argument(1))?;
    Ok(index_or_minus_one(found))
}

pub(super) fn last_index_of(s: Any, args: Array) -> Result<Any, Any> {
    let found = String::try_from(s)?.last_index_of(args.argument(0), args.argument(1))?;
    Ok(index_or_minus_one(found))
}

pub(super) fn ends_with(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .ends_with(args.argument(0), args.argument(1))
        .to_any_result()
}

pub(super) fn slice(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .slice(args.argument(0), args.argument(1))
        .to_any_result()
}

pub(super) fn substring(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .substring(args.argument(0), args.argument(1))
        .to_any_result()
}

pub(super) fn repeat(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .repeat(args.argument(0))
        .to_any_result()
}

pub(super) fn pad_start(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .pad(args.argument(0), args.argument(1), true)
        .to_any_result()
}

pub(super) fn pad_end(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .pad(args.argument(0), args.argument(1), false)
        .to_any_result()
}

pub(super) fn trim(s: Any, _: Array) -> Result<Any, Any> {
    Ok(String::try_from(s)?.trim(true, true).to_any())
}

pub(super) fn trim_start(s: Any, _: Array) -> Result<Any, Any> {
    Ok(String::try_from(s)?.trim(true, false).to_any())
}

pub(super) fn trim_end(s: Any, _: Array) -> Result<Any, Any> {
    Ok(String::try_from(s)?.trim(false, true).to_any())
}

pub(super) fn replace(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .replace(args.argument(0), args.argument(1))
        .to_any_result()
}

pub(super) fn replace_all(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .replace_all(args.argument(0), args.argument(1))
        .to_any_result()
}

pub(super) fn split(s: Any, args: Array) -> Result<Any, Any> {
    String::try_from(s)?
        .split(args.argument(0), args.argument(1))
        .to_any_result()
}
