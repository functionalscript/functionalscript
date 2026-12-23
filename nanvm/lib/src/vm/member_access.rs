//! The indexed read every receiver's `.` / `[]` (`Any::dot`) and the
//! `entry` helper (`Any::entry`) share: an `Array` and a `String` both index
//! by an in-bounds integer, given as a `Number` or its canonical decimal
//! string, and both answer `"length"`, so the rule lives once here and each
//! receiver supplies only how it reads an element.
//!
//! The rule is [`indexed_key`], which says what a key names and nothing
//! about the answer. A read that keeps the value answers here, and a view
//! of the receiver answers in its own form (`vm/view.rs`), so a value and
//! its view cannot name different things.
//!
//! Around every receiver read, `Any::entry` and the `.` node's `Member`
//! alike, sit the two policies they share: [`non_nullish_receiver`] opens
//! the read and [`undefined_if_absent`] closes it.

use crate::vm::Ref;
use crate::{
    common::sized_index::SizedIndex,
    vm::{
        Any, Index, Number, String, ToAny, error, known_strings, string_coercion::number_to_string,
        throw,
    },
};

/// Check the receiver for the `TypeError` a nullish value throws —
/// before any key handling, as `ToObject` runs before `ToPropertyKey`
/// (<https://tc39.es/ecma262/#sec-object.getownpropertydescriptor>).
pub(crate) fn non_nullish_receiver(v: &Any) {
    if v.is_nullish() {
        throw(error::nullish_to_object());
    }
}

/// The property read, `undefined` where the receiver has no such member.
pub(crate) fn undefined_if_absent(v: Option<crate::vm::VAny<'_>>) -> Any {
    v.map_or_else(Any::undefined, crate::vm::ViewAny::to_any)
}

/// Whether a key is the one name every indexed receiver and a function
/// answer besides their indices: `Array`'s, `String`'s and `Function`'s
/// `.length`. The name is the VM's own descriptor of it, which a compiled
/// module reuses for its literal, so the two compare by address; a key built
/// while the program runs is compared by its code units.
pub(crate) fn is_length(key: &String) -> bool {
    *key == String::from_static(&known_strings::LENGTH)
}

/// `container[key]` for an indexed receiver: an in-bounds index — given as
/// a `Number` or its canonical decimal string — is `read`, the string key
/// `"length"` reads the length, and every other key is `None`, for the
/// caller (`Any::dot`) to turn into `undefined` — the same contract
/// `Object::member_access` and `Function::member_access` have.
///
/// `.length` is reachable only through the string key `"length"` — never
/// through a number, the way JS itself never lets
/// `array[array.length]` collide with `array["length"]`.
pub(crate) fn indexed_member_access<'a, T: SizedIndex<u32>>(
    container: &'a T,
    key: crate::vm::VAny<'_>,
    read: impl FnOnce(&'a T, u32) -> crate::vm::VAny<'a>,
) -> Option<crate::vm::VAny<'a>> {
    let length = container.length();
    let named = match key.unpack_ref() {
        Ref::Number(n) => indexed_key(length, Index::Number(n)),
        Ref::String(s) => indexed_name(length, s),
        _ => Indexed::Absent,
    };
    kept(container, named, read)
}

/// The same read for a key the compiler resolved.
pub(crate) fn indexed_read<'a, T: SizedIndex<u32>>(
    container: &'a T,
    key: Index,
    read: impl FnOnce(&'a T, u32) -> crate::vm::VAny<'a>,
) -> Option<crate::vm::VAny<'a>> {
    kept(container, indexed_key(container.length(), key), read)
}

/// What a key names on an indexed receiver.
#[derive(Clone, Copy)]
pub(crate) enum Indexed {
    /// The element at this index, which is in bounds.
    Element(u32),
    /// The length, which the name `"length"` reads.
    Length,
    /// Nothing the receiver owns.
    Absent,
}

/// What a key the compiler resolved names on an indexed receiver `length`
/// elements long. A literal element already fits in a `u32`. Only the
/// bounds depend on the receiver. A computed number still needs the
/// canonical-index check.
///
/// Inlined into each read, where the key is most often a literal element
/// and all that is left of this is a comparison with the length. Out of
/// line, a read of `a[0]` or `s[1]` takes about a fifth longer. Always:
/// with the hint alone the compiler stopped inlining it once dropping a
/// value held its count test in line.
#[inline(always)]
pub(crate) fn indexed_key(length: u32, key: Index) -> Indexed {
    match key {
        Index::Element(i) => in_bounds(length, Some(i)),
        Index::Number(n) => in_bounds(length, canonical_index(n)),
        Index::String(s) => indexed_name(length, &String::from_static(s)),
    }
}

fn indexed_name(length: u32, key: &String) -> Indexed {
    if is_length(key) {
        Indexed::Length
    } else {
        in_bounds(length, string_to_index(key))
    }
}

/// What a read that keeps the value answers, each element as `read` reads
/// it.
fn kept<'a, T: SizedIndex<u32>>(
    container: &'a T,
    named: Indexed,
    read: impl FnOnce(&'a T, u32) -> crate::vm::VAny<'a>,
) -> Option<crate::vm::VAny<'a>> {
    match named {
        Indexed::Element(i) => Some(read(container, i)),
        Indexed::Length => Some(crate::vm::ViewAny::unowned(
            Number::from(container.length()).to_any(),
        )),
        Indexed::Absent => None,
    }
}

/// The name an object knows a key by. Object keys retain their decimal
/// spelling even for a known element.
pub(crate) fn property_name(key: Index) -> String {
    match key {
        Index::String(s) => String::from_static(s),
        Index::Number(n) => number_to_string(n),
        Index::Element(i) => number_to_string(i.into()),
    }
}

/// The element a canonical index string names, `container["0"]`,
/// `container["1"]`, …, in bounds, as `read` reads it: the one kind of own
/// property an indexed receiver enumerates, and so what the `entry` helper
/// (`Any::entry`) reads of one — `.length` is own but not enumerable, and
/// `indexed_name` answers it.
pub(crate) fn indexed_entry<'a, T: SizedIndex<u32>>(
    container: &'a T,
    key: &String,
    read: impl FnOnce(&'a T, u32) -> crate::vm::VAny<'a>,
) -> Option<crate::vm::VAny<'a>> {
    let named = in_bounds(container.length(), string_to_index(key));
    kept(container, named, read)
}

/// The element at `index`, when there is one and it is below `length`. The
/// bound is checked before an element is read, so a receiver's own
/// `Index<u32>`, which panics out of bounds by ordinary Rust convention
/// (`vm/array/index.rs`, `vm/string/index.rs`), is never reached with a
/// bad index.
fn in_bounds(length: u32, index: Option<u32>) -> Indexed {
    match index {
        Some(i) if i < length => Indexed::Element(i),
        _ => Indexed::Absent,
    }
}

/// A `Number` key that denotes a valid array/string index: a non-negative
/// integer that fits in `u32`. `-0.0` passes (`-0.0 < 0.0` is `false` and
/// `(-0.0).fract()` is `0.0`), matching real JS: a numeric `-0` key
/// stringifies to `"0"` and indexes element `0`, unlike the *string* key
/// `"-0"`, which `string_to_index` below rejects (it round-trips to `"0"`,
/// not back to itself, so it never denotes an index).
pub(crate) fn canonical_index(n: Number) -> Option<u32> {
    let n: f64 = n.into();
    if !n.is_finite() || n < 0.0 || n.fract() != 0.0 || n > u32::MAX as f64 {
        return None;
    }
    Some(n as u32)
}

/// A `String` key that is the canonical decimal form of an index: `"0"`,
/// or a nonempty run of ASCII digits with no leading zero. This is
/// deliberately narrower than `str::parse`, which alone would accept
/// `"01"` and `"+1"` — neither is `array[1]`'s or `string[1]`'s key in
/// real JS, only `["1"]` is, and admitting them here would make two
/// different strings read the same element.
///
/// Walks the UTF-16 code units directly (`String`'s `Index<u32>` /
/// `SizedIndex`) instead of decoding the whole key into a heap-allocated
/// `std::string::String` first — this runs on every string-keyed
/// `Array`/`String` access, not just the rare match, so it avoids both the
/// allocation and `char::decode_utf16`'s lossy surrogate replacement for
/// what is otherwise a pure ASCII-digit scan.
pub(crate) fn string_to_index(s: &String) -> Option<u32> {
    let len = s.length();
    if len == 0 {
        return None;
    }
    let digit = |unit: u16| -> Option<u32> {
        (b'0' as u16..=b'9' as u16)
            .contains(&unit)
            .then(|| (unit - b'0' as u16) as u32)
    };
    let first = digit(s.item(0))?;
    if len == 1 {
        return Some(first);
    }
    // More than one digit: a leading zero (as in "01") is never canonical.
    if first == 0 {
        return None;
    }
    let mut value = first;
    for i in 1..len {
        value = value.checked_mul(10)?.checked_add(digit(s.item(i))?)?;
    }
    Some(value)
}

#[cfg(test)]
mod tests {
    use super::{indexed_entry, indexed_member_access};
    use crate::vm::{
        Any, Array, Function, Index, Number, StaticString, String, ToAny, ToArray, ToObject, ascii,
        known_strings,
    };

    #[test]
    fn typed_keys_match_value_keys_on_each_receiver() {
        static LEADING_ZERO: StaticString = {
            static UNITS: [u8; 2] = *b"01";
            ascii(&UNITS)
        };
        let array = [true.to_any(), false.to_any()].to_array();
        let text = String::from_utf8("😀");
        let function = Function::static_function(|_, _| Any::undefined(), 1, [].to_array(), None);
        let object = ["0", "01", "length", "4294967295", "0.5", "NaN"]
            .map(|name| (String::from_utf8(name), true.to_any()))
            .to_object();
        let check = |key: Index, value: Any| {
            assert_eq!(
                array.member_index(key).map(crate::vm::ViewAny::to_any),
                array
                    .member_access(value.view())
                    .map(crate::vm::ViewAny::to_any)
            );
            assert_eq!(
                text.member_index(key).map(crate::vm::ViewAny::to_any),
                text.member_access(value.view())
                    .map(crate::vm::ViewAny::to_any)
            );
            assert_eq!(
                function.member_index(key).map(crate::vm::ViewAny::to_any),
                function
                    .member_access(value.view())
                    .map(crate::vm::ViewAny::to_any)
            );
            assert_eq!(
                object.member_index(key).map(crate::vm::ViewAny::to_any),
                object
                    .member_access(value.view())
                    .map(crate::vm::ViewAny::to_any)
            );
        };
        for name in [&known_strings::ZERO, &LEADING_ZERO, &known_strings::LENGTH] {
            check(Index::String(name), String::from_static(name).into());
        }
        // The name is the VM's own descriptor, found by its address.
        let length = Index::String(&known_strings::LENGTH);
        assert_eq!(
            array.member_index(length).map(crate::vm::ViewAny::to_any),
            Some(2.0.to_any())
        );
        assert_eq!(
            text.member_index(length).map(crate::vm::ViewAny::to_any),
            Some(2.0.to_any())
        );
        assert_eq!(
            function
                .member_index(length)
                .map(crate::vm::ViewAny::to_any),
            Some(1.0.to_any())
        );
        for i in [0, 1, 2, u32::MAX] {
            check(Index::Element(i), Number::from(i).to_any());
        }
        for n in [-0.0, 0.5, 1.0, -1.0, f64::NAN, f64::INFINITY] {
            check(Index::Number(n.into()), n.to_any());
        }
    }

    /// What the element `i` reads as here: its index, so a check expects
    /// which element the rule reads rather than what it holds. What a read
    /// returns is each receiver's own (`vm/array/member_access.rs`,
    /// `vm/string/member_access.rs`).
    fn element(i: u32) -> Any {
        Number::from(i).to_any()
    }

    /// `check`, against an `Array` and a `String` three elements long,
    /// handed `receiver[key]` and the entry a key names, each reading an
    /// element as `element`.
    fn each(check: impl Fn(&dyn Fn(Any) -> Option<Any>, &dyn Fn(&str) -> Option<Any>)) {
        let array: Array = ["a", "b", "c"]
            .map(crate::vm::unstable::string_any)
            .to_array();
        check(
            &|key| {
                indexed_member_access(&array, key.view(), |_, i| {
                    crate::vm::ViewAny::unowned(element(i))
                })
                .map(crate::vm::ViewAny::to_any)
            },
            &|key| {
                indexed_entry(&array, &String::from_utf8(key), |_, i| {
                    crate::vm::ViewAny::unowned(element(i))
                })
                .map(crate::vm::ViewAny::to_any)
            },
        );
        let string: String = String::from_utf8("abc");
        check(
            &|key| {
                indexed_member_access(&string, key.view(), |_, i| {
                    crate::vm::ViewAny::unowned(element(i))
                })
                .map(crate::vm::ViewAny::to_any)
            },
            &|key| {
                indexed_entry(&string, &String::from_utf8(key), |_, i| {
                    crate::vm::ViewAny::unowned(element(i))
                })
                .map(crate::vm::ViewAny::to_any)
            },
        );
    }

    #[test]
    fn numeric_index_reads_element() {
        each(|get, _| {
            assert_eq!(get(0.0.to_any()), Some(element(0)));
            assert_eq!(get(2.0.to_any()), Some(element(2)));
        });
    }

    /// A numeric `-0` key stringifies to `"0"` before it is ever used as a
    /// key, in real JS as here, so it reads the same element `0` does —
    /// unlike the *string* key `"-0"`, which `non_canonical_string_index_is_none`
    /// below covers.
    #[test]
    fn negative_zero_index_reads_first_element() {
        each(|get, _| assert_eq!(get((-0.0f64).to_any()), Some(element(0))));
    }

    #[test]
    fn non_integer_or_negative_numeric_index_is_none() {
        each(|get, _| {
            assert_eq!(get(0.5.to_any()), None);
            assert_eq!(get((-1.0f64).to_any()), None);
        });
    }

    #[test]
    fn canonical_string_index_reads_element() {
        each(|get, _| {
            assert_eq!(get(String::from_utf8("0").into()), Some(element(0)));
            assert_eq!(get(String::from_utf8("2").into()), Some(element(2)));
        });
    }

    /// None of these round-trip to themselves through `ToNumber` then
    /// `ToString` the way `"0"`/`"1"`/… do, so none of them is the
    /// canonical form of any index — admitting them would let two
    /// different strings read the same element.
    #[test]
    fn non_canonical_string_index_is_none() {
        each(|get, _| {
            for key in ["01", "+0", "1.0", " 0", "-0", ""] {
                assert_eq!(
                    get(String::from_utf8(key).into()),
                    None,
                    "key {key:?} must not read an element"
                );
            }
        });
    }

    /// The index `3` on a receiver three elements long is out of range,
    /// as a number or as a string. `.length` is looked up only through the
    /// string key `"length"`, so the number `3` is not a second spelling
    /// of it.
    #[test]
    fn out_of_range_index_is_none() {
        each(|get, _| {
            assert_eq!(get(3.0.to_any()), None);
            assert_eq!(get(String::from_utf8("3").into()), None);
        });
    }

    #[test]
    fn length_key_reads_length() {
        each(|get, _| assert_eq!(get(String::from_utf8("length").into()), Some(3.0.to_any())));
    }

    #[test]
    fn unrelated_key_is_none() {
        each(|get, _| assert_eq!(get(true.to_any()), None));
    }

    /// An entry is an element and never the length.
    #[test]
    fn entry_reads_element_not_length() {
        each(|_, entry| {
            assert_eq!(entry("1"), Some(element(1)));
            assert_eq!(entry("3"), None);
            assert_eq!(entry("01"), None);
            assert_eq!(entry("length"), None);
        });
    }
}
