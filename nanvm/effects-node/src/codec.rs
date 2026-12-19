//! Reading the operations' requests from VM values and writing their answers
//! to them, for the handwritten dispatch of [`crate::Native`].
//!
//! A request is data a program built, so it can be wrong in ways a Rust
//! signature cannot be: it is read with [`Malformed`] as its failure, and that
//! is not an operation's own (`IoChannel`): it is the request that was not
//! one, which the JavaScript runners meet as an `assert`.
//!
//! A `Vec`, the bytes of a file, is the language's bit vector: a `bigint` whose
//! magnitude is the bits with a leading `1` as its stop bit, negative where
//! the first bit was `0`, and `0n` for none (`fjs/types/bit_vec`). As the Node
//! runner's `fromVec` does, a trailing partial byte is zero-padded in its low
//! bits, so any such vector is bytes.

use nanvm_lib::{
    common::sized_index::SizedIndex,
    vm::{
        Any, Array, BigInt, Nullish, Number, Object, Ref, ToAny, ToArray, ToObject, VAny,
        unstable::{bigint_any_words, string_any, string_key},
    },
};

/// A request that is not one the operation takes: what it was, in words.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Malformed(pub String);

fn malformed<T>(what: impl Into<String>) -> Result<T, Malformed> {
    Err(Malformed(what.into()))
}

// Reading

/// Argument `index` of the payload, which must be there.
pub fn argument<'a>(payload: &'a Array, index: u32, name: &str) -> Result<VAny<'a>, Malformed> {
    match payload.present(index) {
        Some(any) => Ok(any),
        None => malformed(format!("missing argument {index}, `{name}`")),
    }
}

/// The payload may hold no more than the operation's parameters: its
/// parameter tuple is closed.
pub fn arity(payload: &Array, parameters: u32) -> Result<(), Malformed> {
    if payload.length() > parameters {
        return malformed(format!(
            "{} arguments where at most {parameters} are taken",
            payload.length()
        ));
    }
    Ok(())
}

pub fn decode_string(any: VAny<'_>) -> Result<String, Malformed> {
    let Some(string) = any.try_string() else {
        return malformed("not a string");
    };
    Ok(String::from(&*string))
}

/// A `Vec` as its bytes: the magnitude's bits, big-endian, with the stop bit
/// cleared where the vector was negative. A trailing partial byte is
/// zero-padded in its low bits, as `fromVec` pads it for the Node runner.
pub fn decode_bytes(any: VAny<'_>) -> Result<Vec<u8>, Malformed> {
    let Some(vec) = any.try_bigint() else {
        return malformed("not a bit vector");
    };
    let words = vec.length();
    if words == 0 {
        return Ok(Vec::new());
    }
    let negative = *vec < BigInt::default();
    let top = vec.item(words - 1);
    let bits = 64 * (words - 1) + (64 - top.leading_zeros());
    let count = bits.div_ceil(8);
    let padding = 8 * count - bits;
    // byte `i` (from the least significant) of the magnitude shifted left by
    // `padding`: the eight bits of the magnitude from bit `8 * i - padding`.
    let byte = |i: u32| {
        let at = 8 * i;
        if at < padding {
            (vec.item(0) << (padding - at)) as u8
        } else {
            let (word, offset) = ((at - padding) / 64, (at - padding) % 64);
            let low = vec.item(word) >> offset;
            let high = if offset > 56 && word + 1 < words {
                vec.item(word + 1) << (64 - offset)
            } else {
                0
            };
            (low | high) as u8
        }
    };
    let mut bytes: Vec<u8> = (0..count).rev().map(byte).collect();
    if negative {
        bytes[0] &= 0x7f;
    }
    Ok(bytes)
}

/// An array read element by element.
pub fn decode_array<T>(
    any: VAny<'_>,
    f: impl Fn(VAny<'_>) -> Result<T, Malformed>,
) -> Result<Vec<T>, Malformed> {
    match any.try_array() {
        Some(array) => array.as_slice().iter().map(|v| f(v.view())).collect(),
        None => malformed("not an array"),
    }
}

/// A constant: this very string.
pub fn decode_literal(any: VAny<'_>, expected: &str) -> Result<(), Malformed> {
    if decode_string(any)? == expected {
        Ok(())
    } else {
        malformed(format!("not `{expected}`"))
    }
}

/// One of the strings, as its position.
pub fn decode_choice(any: VAny<'_>, choices: &[&str]) -> Result<usize, Malformed> {
    let chosen = decode_string(any)?;
    match choices.iter().position(|c| *c == chosen) {
        Some(i) => Ok(i),
        None => malformed(format!("`{chosen}` is not one of {choices:?}")),
    }
}

pub fn decode_number(any: VAny<'_>) -> Result<f64, Malformed> {
    match any.unpack_ref() {
        Ref::Number(number) => Ok(f64::from(number)),
        _ => malformed("not a number"),
    }
}

/// `null` is `None`; anything else is read by `f`.
pub fn decode_nullable<T>(
    any: VAny<'_>,
    f: impl FnOnce(VAny<'_>) -> Result<T, Malformed>,
) -> Result<Option<T>, Malformed> {
    if matches!(any.unpack_ref(), Ref::Nullish(Nullish::Null)) {
        Ok(None)
    } else {
        f(any).map(Some)
    }
}

/// An argument or member that may be left out, or passed as `undefined`.
pub fn decode_optional<T>(
    any: Option<VAny<'_>>,
    f: impl FnOnce(VAny<'_>) -> Result<T, Malformed>,
) -> Result<Option<T>, Malformed> {
    any.filter(|v| !v.is_undefined()).map(f).transpose()
}

/// A flag, `or(option, true)`: left out is `false`, `true` is `true`.
pub fn decode_flag(any: Option<VAny<'_>>) -> Result<bool, Malformed> {
    match any {
        None => Ok(false),
        Some(any) => match any.unpack_ref() {
            Ref::Boolean(true) => Ok(true),
            _ => malformed("a flag that is not `true`"),
        },
    }
}

/// A constant: `true`.
pub fn decode_true(any: VAny<'_>) -> Result<(), Malformed> {
    match any.unpack_ref() {
        Ref::Boolean(true) => Ok(()),
        _ => malformed("not `true`"),
    }
}

/// A closed struct: an object with these keys and no others.
pub fn decode_object<'a>(
    any: VAny<'a>,
    keys: &[&str],
) -> Result<nanvm_lib::vm::ViewObject<'a>, Malformed> {
    let Some(object) = any.try_object() else {
        return malformed("not an object");
    };
    for key in object.own_entries().keys() {
        let key = String::from(key);
        if !keys.contains(&key.as_str()) {
            return malformed(format!("unexpected member `{key}`"));
        }
    }
    Ok(object)
}

/// A member of a struct, if it is there.
pub fn member<'a>(object: &'a Object, key: &str) -> Option<VAny<'a>> {
    object.own_property(&string_key(key))
}

/// A member of a struct that must be there.
pub fn required<'a>(object: &'a Object, key: &str) -> Result<VAny<'a>, Malformed> {
    match member(object, key) {
        Some(any) => Ok(any),
        None => malformed(format!("missing member `{key}`")),
    }
}

// Writing

pub fn encode_string(v: String) -> Any {
    string_any(&v)
}

pub fn encode_number(v: f64) -> Any {
    Number::from(v).to_any()
}

/// `undefined`, what an operation with nothing to return answers.
pub fn encode_nothing(_: ()) -> Any {
    Nullish::Undefined.to_any()
}

pub fn encode_nullable<T>(v: Option<T>, f: impl FnOnce(T) -> Any) -> Any {
    match v {
        Some(v) => f(v),
        None => Nullish::Null.to_any(),
    }
}

/// A tagged tuple: `[tag, item]`.
pub fn encode_tuple(tag: &str, item: Any) -> Any {
    [string_any(tag), item].to_array().to_any()
}

pub fn encode_bool(v: bool) -> Any {
    v.to_any()
}

/// Bytes as a `Vec`: the bits with a stop bit in front, negated where the
/// first bit was `0`.
pub fn encode_bytes(bytes: Vec<u8>) -> Any {
    let Some(&first) = bytes.first() else {
        return bigint_any_words(false, &[]);
    };
    let words: Vec<u64> = bytes
        .rchunks(8)
        .map(|chunk| {
            chunk
                .iter()
                .fold(0u64, |word, &b| (word << 8) | u64::from(b))
        })
        .collect();
    let mut words = words;
    let last = words.len() - 1;
    let top_bits = 8 * (bytes.len() - 8 * last) as u32;
    words[last] |= 1u64 << (top_bits - 1);
    bigint_any_words(first & 0x80 == 0, &words)
}

pub fn encode_array<T>(v: Vec<T>, f: impl Fn(T) -> Any) -> Any {
    v.into_iter().map(f).to_array().to_any()
}

/// A struct: its members that are there, in order.
pub fn encode_object<const N: usize>(members: [Option<(&str, Any)>; N]) -> Any {
    members
        .into_iter()
        .flatten()
        .map(|(key, value)| (string_key(key), value))
        .to_object()
        .to_any()
}

/// The `Result` of an operation that succeeded: `['ok', value]`.
pub fn encode_ok(value: Any) -> Any {
    encode_tuple("ok", value)
}

/// The `Result` of an operation that failed: `['error', error]`.
pub fn encode_error(error: Any) -> Any {
    encode_tuple("error", error)
}

/// The inverse of [`encode_result`]: an `['ok', value]` or `['error', error]`
/// tuple as the `Result` it spells. The runners never read one back, so it
/// is the tests' own: they unwrap a program's answer with it, and the
/// harness's through the `test-support` feature.
#[cfg(any(test, feature = "test-support"))]
pub fn decode_result(any: Any) -> Result<Result<Any, Any>, Malformed> {
    let Ok(tuple) = Array::try_from(any) else {
        return malformed("not a result tuple");
    };
    if tuple.length() != 2 {
        return malformed("not a result tuple");
    }
    let value = tuple.item(1).to_any();
    Ok(match decode_choice(tuple.item(0), &["ok", "error"])? {
        0 => Ok(value),
        _ => Err(value),
    })
}

/// A `Result` as the language reads one: `['ok', value]` or `['error', error]`.
pub fn encode_result(result: Result<Any, Any>) -> Any {
    match result {
        Ok(value) => encode_ok(value),
        Err(error) => encode_error(error),
    }
}

#[cfg(test)]
mod test {
    use super::*;

    #[test]
    fn decode_result_inverts_encode_result() {
        let value: Any = string_any("v");
        assert_eq!(
            decode_result(encode_result(Ok(value.clone()))),
            Ok(Ok(value.clone()))
        );
        assert_eq!(
            decode_result(encode_result(Err(value.clone()))),
            Ok(Err(value))
        );
    }

    #[test]
    fn decode_result_refuses_what_is_not_one() {
        let not = |any: Any| assert!(decode_result(any).is_err());
        not(string_any("ok"));
        not([string_any("ok")].to_array().to_any());
        not([string_any("ok"), string_any("v"), string_any("w")]
            .to_array()
            .to_any());
        not(encode_tuple("done", string_any("v")));
    }
}
