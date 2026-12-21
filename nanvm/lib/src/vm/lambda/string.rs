//! `String.prototype`'s member functions the VM answers natively: the table
//! `method` consults for a string receiver, and one adapter per built-in
//! reading the call's arguments into the typed method it calls, under
//! `vm/string/`. The contracts are `vm/string/README.md`'s. A name the
//! runtime defines — `startsWith`, `codePointAt`, `concat` — has no entry here: the
//! call step finds its body through the runtime value (`vm/runtime.rs`).

use super::descriptor::argument;
use super::method::{Named, call_typed, index_or_minus_one};
use crate::vm::{Any, ToAny, known_strings};

/// `String.prototype`'s.
pub(super) fn string() -> [Named; 22] {
    [
        (&known_strings::AT, |r, a| call_typed(r, a, at)),
        (&known_strings::CHAR_AT, |r, a| call_typed(r, a, char_at)),
        (&known_strings::CHAR_CODE_AT, |r, a| {
            call_typed(r, a, char_code_at)
        }),
        (&known_strings::ENDS_WITH, |r, a| {
            call_typed(r, a, ends_with)
        }),
        (&known_strings::INCLUDES, |r, a| call_typed(r, a, includes)),
        (&known_strings::INDEX_OF, |r, a| call_typed(r, a, index_of)),
        (&known_strings::IS_WELL_FORMED, |r, a| {
            call_typed(r, a, is_well_formed)
        }),
        (&known_strings::LAST_INDEX_OF, |r, a| {
            call_typed(r, a, last_index_of)
        }),
        (&known_strings::PAD_END, |r, a| call_typed(r, a, pad_end)),
        (&known_strings::PAD_START, |r, a| {
            call_typed(r, a, pad_start)
        }),
        (&known_strings::REPEAT, |r, a| call_typed(r, a, repeat)),
        (&known_strings::REPLACE, |r, a| call_typed(r, a, replace)),
        (&known_strings::REPLACE_ALL, |r, a| {
            call_typed(r, a, replace_all)
        }),
        (&known_strings::SLICE, |r, a| call_typed(r, a, slice)),
        (&known_strings::SPLIT, |r, a| call_typed(r, a, split)),
        (&known_strings::SUBSTRING, |r, a| {
            call_typed(r, a, substring)
        }),
        (&known_strings::TO_LOWER_CASE, |r, a| {
            call_typed(r, a, to_lower_case)
        }),
        (&known_strings::TO_UPPER_CASE, |r, a| {
            call_typed(r, a, to_upper_case)
        }),
        (&known_strings::TO_WELL_FORMED, |r, a| {
            call_typed(r, a, to_well_formed)
        }),
        (&known_strings::TRIM, |r, a| call_typed(r, a, trim)),
        (&known_strings::TRIM_END, |r, a| call_typed(r, a, trim_end)),
        (&known_strings::TRIM_START, |r, a| {
            call_typed(r, a, trim_start)
        }),
    ]
}

pub(super) fn at(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.at(argument(args, 0).to_any())
}

pub(super) fn char_at(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.char_at(argument(args, 0).to_any()).to_any()
}

pub(super) fn char_code_at(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.char_code_at(argument(args, 0).to_any()).to_any()
}

pub(super) fn is_well_formed(s: crate::vm::ViewString<'_>, _: &[Any]) -> Any {
    s.is_well_formed().to_any()
}

pub(super) fn to_well_formed(s: crate::vm::ViewString<'_>, _: &[Any]) -> Any {
    s.to_well_formed().to_any()
}

pub(super) fn to_lower_case(s: crate::vm::ViewString<'_>, _: &[Any]) -> Any {
    s.to_lower_case().to_any()
}

pub(super) fn to_upper_case(s: crate::vm::ViewString<'_>, _: &[Any]) -> Any {
    s.to_upper_case().to_any()
}

pub(super) fn includes(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.includes(argument(args, 0).to_any(), argument(args, 1).to_any())
        .to_any()
}

pub(super) fn index_of(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    let found = s.index_of(argument(args, 0).to_any(), argument(args, 1).to_any());
    index_or_minus_one(found)
}

pub(super) fn last_index_of(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    let found = s.last_index_of(argument(args, 0).to_any(), argument(args, 1).to_any());
    index_or_minus_one(found)
}

pub(super) fn ends_with(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.ends_with(argument(args, 0).to_any(), argument(args, 1).to_any())
        .to_any()
}

pub(super) fn slice(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.slice(argument(args, 0).to_any(), argument(args, 1).to_any())
        .to_any()
}

pub(super) fn substring(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.substring(argument(args, 0).to_any(), argument(args, 1).to_any())
        .to_any()
}

pub(super) fn repeat(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.repeat(argument(args, 0).to_any()).to_any()
}

pub(super) fn pad_start(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.pad(argument(args, 0).to_any(), argument(args, 1).to_any(), true)
        .to_any()
}

pub(super) fn pad_end(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.pad(
        argument(args, 0).to_any(),
        argument(args, 1).to_any(),
        false,
    )
    .to_any()
}

pub(super) fn trim(s: crate::vm::ViewString<'_>, _: &[Any]) -> Any {
    s.trim(true, true).to_any()
}

pub(super) fn trim_start(s: crate::vm::ViewString<'_>, _: &[Any]) -> Any {
    s.trim(true, false).to_any()
}

pub(super) fn trim_end(s: crate::vm::ViewString<'_>, _: &[Any]) -> Any {
    s.trim(false, true).to_any()
}

pub(super) fn replace(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.replace(argument(args, 0).to_any(), argument(args, 1).to_any())
        .to_any()
}

pub(super) fn replace_all(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.replace_all(argument(args, 0).to_any(), argument(args, 1).to_any())
        .to_any()
}

pub(super) fn split(s: crate::vm::ViewString<'_>, args: &[Any]) -> Any {
    s.split(argument(args, 0).to_any(), argument(args, 1).to_any())
        .to_any()
}
